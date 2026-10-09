import asyncio
import base64

import httpx
import pytest
from fastapi import HTTPException
from starlette.requests import Request

from api.keycloak import get_keycloak_users
from api.taxii import _get_auth_header
from controllers.config import get_taxii_conf
from controllers.user import _get_group_list, format_user_profile
from startup.config import load_custom_config
from startup.env import Settings

pytestmark = pytest.mark.unit


def test_keycloak_profile_filters_roles_without_mutating_claims():
    roles = ["offline_access", "uma_authorization", "default-roles-imx", "imx-user", "analysts"]
    user = {"preferred_username": "alice", "realm_access": {"roles": roles.copy()}}
    settings = Settings(oidc_provider="keycloak", config={"taxii_servers": {}})
    profile = format_user_profile(user, settings)
    assert profile == {"username": "alice", "roles": ["imx-user", "analysts"]}
    assert user["realm_access"]["roles"] == roles
    assert _get_group_list(profile["roles"]) == ["analysts"]
    assert profile["roles"] == ["imx-user", "analysts"]


def test_config_loader_validates_json_and_unwraps_custom_config(tmp_path):
    config_file = tmp_path / "config.json"
    config_file.write_text('{"custom_config": {"taxii_servers": {}}}')
    config, loaded_file = load_custom_config(config_file)
    assert config == {"taxii_servers": {}}
    assert loaded_file == str(config_file)
    config_file.write_text("[]")
    with pytest.raises(ValueError, match="JSON object"):
        load_custom_config(config_file)


def test_unknown_taxii_target_is_a_not_found_error():
    settings = Settings(config={"taxii_servers": {}})
    with pytest.raises(HTTPException) as error:
        get_taxii_conf(settings, "unknown")
    assert error.value.status_code == 404


def test_taxii_basic_auth_reads_config_dictionary():
    request = Request({"type": "http", "headers": []})
    header = _get_auth_header({"auth": "basic", "username": "user", "password": "secret"}, request)
    assert base64.b64decode(header.removeprefix("Basic ")) == b"user:secret"
    assert _get_auth_header({"auth": "oidc", "client": "imx"}, request) == ""


@pytest.mark.parametrize(
    ("groups", "expected_users"),
    [
        ([], []),
        (["all"], ["all"]),
        (["all", "analysts"], ["all"]),
        (["analysts", "reviewers"], ["analysts", "reviewers"]),
    ],
)
def test_keycloak_user_lookup_respects_group_selection(monkeypatch, groups, expected_users):
    requests = []

    def respond(request):
        requests.append(request)
        assert request.headers["Authorization"] == "Bearer admin-token"
        path = request.url.path
        assert path.startswith("/admin/realms/imx/")
        username = path.split("/")[-2] if "/roles/" in path else "all"
        return httpx.Response(200, json=[{"username": username}])

    client_factory = httpx.AsyncClient
    monkeypatch.setattr(
        httpx, "AsyncClient", lambda **kwargs: client_factory(transport=httpx.MockTransport(respond), **kwargs)
    )
    request = Request({"type": "http", "headers": [(b"authorization", b"Bearer admin-token")]})
    settings = Settings(oidc_issuer="https://identity.example/realms/imx" if groups else "")

    users = asyncio.run(get_keycloak_users(request, groups, settings))

    assert [user["username"] for user in users] == expected_users
    assert len(requests) == len(expected_users)
