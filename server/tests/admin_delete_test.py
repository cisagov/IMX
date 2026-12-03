from unittest.mock import AsyncMock

import pytest
from fastapi.testclient import TestClient

from main import create_app
from startup.env import Settings

pytestmark = pytest.mark.integration


@pytest.mark.parametrize(
    ("path", "controller", "params"),
    [
        ("/admin/group", "remove_group", {"target": "default", "group": "analysts"}),
        ("/admin/role", "remove_role", {"target": "default", "role": "analysts"}),
    ],
)
def test_delete_succeeds_when_the_taxii_server_answers_with_an_empty_body(
    client: TestClient, monkeypatch, path, controller, params
):
    remove = AsyncMock(return_value=None)
    monkeypatch.setattr(f"endpoints.admin.{controller}", remove)

    response = client.delete(path, params=params)

    assert response.status_code == 200
    assert response.json() is None
    remove.assert_awaited_once()


def test_admin_endpoints_reject_non_admin_oidc_user(monkeypatch):
    async def authenticate_non_admin(_request, _settings):
        return {"preferred_username": "alice", "realm_access": {"roles": ["imx-user", "analysts"]}}

    monkeypatch.setitem(
        __import__("startup.auth", fromlist=["_AUTH_STRATEGIES"])._AUTH_STRATEGIES, "oidc", authenticate_non_admin
    )
    remove = AsyncMock(return_value=None)
    monkeypatch.setattr("endpoints.admin.remove_group", remove)

    app = create_app(
        Settings(
            app_env="test",
            auth_mode="oidc",
            oidc_provider="keycloak",
            oidc_issuer="https://identity.example/realms/imx",
            cron_enabled=False,
            config={"taxii_servers": {"default": {"url": "https://taxii.example"}}},
        )
    )
    with TestClient(app) as oidc_client:
        delete_resp = oidc_client.delete("/admin/group", params={"target": "default", "group": "analysts"})
        sso_resp = oidc_client.get("/admin/sso-users")

    assert delete_resp.status_code == 403
    assert sso_resp.status_code == 403
    remove.assert_not_awaited()
