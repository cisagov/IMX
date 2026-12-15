import logging

import pytest
from fastapi.testclient import TestClient

from startup.logging import _HealthProbeAccessFilter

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


def test_health_probes_log_at_debug_level(client: TestClient, caplog: pytest.LogCaptureFixture) -> None:
    """Verify successful health probes are logged at DEBUG rather than INFO."""
    with caplog.at_level(logging.DEBUG, logger="imx.console"):
        assert client.get("/health/live").status_code == 200
        assert client.get("/health/ready").status_code == 200

    probe_records = [
        rec
        for rec in caplog.records
        if rec.name == "imx.console" and ("/health/live" in rec.message or "/health/ready" in rec.message)
    ]
    assert len(probe_records) == 2
    assert all(rec.levelno == logging.DEBUG for rec in probe_records)


def test_uvicorn_access_filter_demotes_healthy_probes_only() -> None:
    """Verify uvicorn.access filter suppresses healthy probes at INFO and demotes them at DEBUG."""
    info_filter = _HealthProbeAccessFilter(logging.INFO)
    debug_filter = _HealthProbeAccessFilter(logging.DEBUG)

    live_record = logging.LogRecord(
        "uvicorn.access",
        logging.INFO,
        "",
        0,
        '%s - "%s %s HTTP/%s" %d',
        ("127.0.0.1:1234", "GET", "/health/live", "1.1", 200),
        None,
    )
    assert info_filter.filter(live_record) is False
    assert live_record.levelno == logging.DEBUG

    ready_record = logging.LogRecord(
        "uvicorn.access",
        logging.INFO,
        "",
        0,
        '%s - "%s %s HTTP/%s" %d',
        ("127.0.0.1:1234", "GET", "/health/ready", "1.1", 200),
        None,
    )
    assert debug_filter.filter(ready_record) is True
    assert ready_record.levelno == logging.DEBUG

    failed_probe = logging.LogRecord(
        "uvicorn.access",
        logging.INFO,
        "",
        0,
        '%s - "%s %s HTTP/%s" %d',
        ("127.0.0.1:1234", "GET", "/health/ready", "1.1", 500),
        None,
    )
    assert info_filter.filter(failed_probe) is True
    assert failed_probe.levelno == logging.INFO

    normal_record = logging.LogRecord(
        "uvicorn.access",
        logging.INFO,
        "",
        0,
        '%s - "%s %s HTTP/%s" %d',
        ("127.0.0.1:1234", "GET", "/taxii/connect", "1.1", 200),
        None,
    )
    assert info_filter.filter(normal_record) is True
    assert normal_record.levelno == logging.INFO
