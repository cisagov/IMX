import httpx
import pytest


@pytest.mark.e2e
def test_running_server_is_ready(live_server_url: str):
    response = httpx.get(f"{live_server_url}/health/ready", timeout=5)
    assert response.status_code == 200
    assert response.json()["status"] == "ready"


@pytest.mark.smoke
def test_running_server_is_alive(live_server_url: str):
    response = httpx.get(f"{live_server_url}/health/live", timeout=5)
    assert response.status_code == 200
    assert response.json()["status"] == "alive"
