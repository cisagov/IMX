from unittest.mock import AsyncMock

import pytest
from fastapi.testclient import TestClient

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
