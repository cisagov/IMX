import os
import socket
import subprocess
import sys
import time
from collections.abc import Generator, Iterator

import httpx
import pytest
from fastapi.testclient import TestClient
from pydantic import SecretStr

from main import create_app
from startup.env import Settings


@pytest.fixture
def none_settings() -> Settings:
    return Settings(
        app_name="test-skeleton-fast-api",
        app_env="test",
        debug=False,
        auth_mode="none",
        cron_enabled=False,
        oidc_provider="none",
        config={
            "taxii_servers": {"default": {"url": "https://taxii.example", "password": "not-public"}},
            "decider": {"enabled": False},
            "default_identity": {"name": "Test"},
            "tlp_config": {},
        },
    )


@pytest.fixture
def basic_settings() -> Settings:
    return Settings(
        app_name="test-skeleton-fast-api",
        app_env="test",
        debug=False,
        auth_mode="basic",
        basic_auth_username="testadmin",
        basic_auth_password=SecretStr("testpass"),
        cron_enabled=False,
        oidc_provider="none",
        config={
            "taxii_servers": {"default": {"url": "https://taxii.example", "password": "not-public"}},
            "decider": {"enabled": False},
            "default_identity": {"name": "Test"},
            "tlp_config": {},
        },
    )


@pytest.fixture
def client(none_settings: Settings) -> Generator[TestClient]:
    app = create_app(none_settings)
    with TestClient(app) as test_client:
        yield test_client


@pytest.fixture
def basic_client(basic_settings: Settings) -> Generator[TestClient]:
    app = create_app(basic_settings)
    with TestClient(app) as test_client:
        yield test_client


@pytest.fixture(scope="session")
def live_server_url() -> Iterator[str]:
    """Start a disposable application unless an external URL was requested."""
    external = os.getenv("E2E_BASE_URL")
    server = None
    if external:
        base_url = external.rstrip("/")
    else:
        with socket.socket() as listener:
            listener.bind(("127.0.0.1", 0))
            port = listener.getsockname()[1]
        base_url = f"http://127.0.0.1:{port}"
        command = [
            sys.executable,
            "-m",
            "uvicorn",
            "main:app",
            "--host",
            "127.0.0.1",
            "--port",
            str(port),
        ]
        server = subprocess.Popen(
            command,
            env={
                **os.environ,
                "AUTH_MODE": "none",
                "CRON_ENABLED": "false",
                "LOGGER": "none",
            },
        )
    try:
        deadline = time.monotonic() + 30
        while time.monotonic() < deadline:
            if server is not None and server.poll() is not None:
                pytest.fail("application exited before becoming ready")
            try:
                if httpx.get(f"{base_url}/health/ready", timeout=1).is_success:
                    break
            except httpx.RequestError:
                pass
            time.sleep(0.2)
        else:
            pytest.fail("application did not become ready within 30 seconds")
        yield base_url
    finally:
        if server is not None:
            server.terminate()
            try:
                server.wait(timeout=5)
            except subprocess.TimeoutExpired:
                server.kill()
                server.wait()
