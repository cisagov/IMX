import pytest
from fastapi.testclient import TestClient

pytestmark = pytest.mark.integration


def test_liveness_probe(client: TestClient) -> None:
    """Verify the Kubernetes liveness probe returns HTTP 200 with alive status."""
    response = client.get("/health/live")
    assert response.status_code == 200
    data = response.json()
    assert data["status"] == "alive"
    assert "uptime_seconds" in data
    assert "X-Request-ID" in response.headers


def test_readiness_probe(client: TestClient) -> None:
    """Verify the Kubernetes readiness probe returns HTTP 200 with ready status and env info."""
    response = client.get("/health/ready")
    assert response.status_code == 200
    data = response.json()
    assert data["status"] == "ready"
    assert data["environment"] == "test"
    assert data["app_name"] == "test-skeleton-fast-api"


def test_health_probes_bypass_authentication(basic_client: TestClient) -> None:
    """Verify Kubernetes health probes bypass authentication even when basic auth is enabled."""
    live_resp = basic_client.get("/health/live")
    assert live_resp.status_code == 200
    assert live_resp.json()["status"] == "alive"

    ready_resp = basic_client.get("/health/ready")
    assert ready_resp.status_code == 200
    assert ready_resp.json()["status"] == "ready"
