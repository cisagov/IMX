import base64

import pytest
from fastapi.testclient import TestClient

pytestmark = pytest.mark.integration


def test_auth_none_mode_permits_access(client: TestClient) -> None:
    """When auth_mode is none, all endpoints should permit access without credentials."""
    resp = client.get("/users/me")
    assert resp.status_code == 200
    data = resp.json()
    assert data == {"username": "anonymous", "roles": ["imx-admin"]}


def test_basic_auth_unauthenticated_rejected(basic_client: TestClient) -> None:
    """When auth_mode is basic, unauthenticated requests to protected endpoints receive 401."""
    resp = basic_client.get("/users/me")
    assert resp.status_code == 401
    assert "WWW-Authenticate" in resp.headers


def test_basic_auth_invalid_credentials_rejected(basic_client: TestClient) -> None:
    """When auth_mode is basic, invalid credentials receive 401."""
    invalid_creds = base64.b64encode(b"wronguser:wrongpass").decode("utf-8")
    headers = {"Authorization": f"Basic {invalid_creds}"}
    resp = basic_client.get("/users/me", headers=headers)
    assert resp.status_code == 401


def test_basic_auth_valid_credentials_accepted(basic_client: TestClient) -> None:
    """When auth_mode is basic, valid credentials return 200 and user payload."""
    valid_creds = base64.b64encode(b"testadmin:testpass").decode("utf-8")
    headers = {"Authorization": f"Basic {valid_creds}"}
    resp = basic_client.get("/users/me", headers=headers)
    assert resp.status_code == 200
    data = resp.json()
    assert data == {"username": "testadmin", "roles": ["imx-admin"]}


def test_cors_preflight_bypasses_auth(basic_client: TestClient) -> None:
    """OPTIONS preflight requests should not require authentication even in basic auth mode."""
    headers = {
        "Origin": "http://localhost:3000",
        "Access-Control-Request-Method": "GET",
    }
    resp = basic_client.options("/users/me", headers=headers)
    assert resp.status_code == 200
