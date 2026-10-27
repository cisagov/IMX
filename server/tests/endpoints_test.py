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


def test_user_me_endpoint(client: TestClient) -> None:
    """Test the /me user profile endpoint."""
    resp = client.get("/users/me")
    assert resp.status_code == 200
    data = resp.json()
    assert data == {"username": "anonymous", "roles": ["imx-admin"]}
