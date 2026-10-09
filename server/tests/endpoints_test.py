import pytest
from fastapi.testclient import TestClient

pytestmark = pytest.mark.integration


def test_test_endpoint(client: TestClient) -> None:
    """Test the /test diagnostic endpoint."""
    resp = client.get("/test")
    assert resp.status_code == 200
    data = resp.json()
    assert data["status"] == "ok"
    assert data["message"] == "Backend is reachable"
    assert "X-Request-ID" in resp.headers


def test_config_endpoint(client: TestClient) -> None:
    """Test the /config endpoint returns sanitized configuration."""
    resp = client.get("/config")
    assert resp.status_code == 200
    data = resp.json()
    assert data["app_name"] == "test-skeleton-fast-api"
    assert data["app_env"] == "test"
    assert data["auth_mode"] == "none"
    assert "basic_auth_password" not in data
    assert "password" not in str(data).lower()


def test_user_me_endpoint(client: TestClient) -> None:
    """Test the /me user profile endpoint."""
    resp = client.get("/users/me")
    assert resp.status_code == 200
    data = resp.json()
    assert data == {"username": "anonymous", "roles": ["imx-admin"]}
