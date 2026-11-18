import base64
from collections.abc import Generator

import httpx
import pytest
from fastapi.testclient import TestClient
from pydantic import SecretStr

import api.http as http_api
from api.virus_total import url_id, vt_healthcheck
from main import create_app
from startup.env import Settings

pytestmark = pytest.mark.unit

RAW_VT_KEY = "vt-secret-api-key"
ENCODED_VT_KEY = base64.b64encode(RAW_VT_KEY.encode()).decode()


def _vt_settings(enabled: bool = True, key: str = ENCODED_VT_KEY) -> Settings:
    return Settings(
        app_name="test-vt",
        app_env="test",
        debug=False,
        auth_mode="none",
        cron_enabled=False,
        oidc_provider="none",
        vt_enabled=enabled,
        vt_url="https://vt.example/",
        vt_key=SecretStr(key),
        vt_ssl=False,
        config={
            "taxii_servers": {"default": {"url": "https://taxii.example"}},
            "decider": {"enabled": False},
            "default_identity": {"name": "Test"},
            "tlp_config": {},
        },
    )


@pytest.fixture
def vt_calls(monkeypatch: pytest.MonkeyPatch) -> list[httpx.Request]:
    recorded: list[httpx.Request] = []
    real_client = httpx.AsyncClient

    def handler(req: httpx.Request) -> httpx.Response:
        recorded.append(req)
        if req.headers.get("x-apikey") != RAW_VT_KEY:
            return httpx.Response(401, json={"error": "Wrong API key"})
        return httpx.Response(200, json={"data": {"id": req.url.path}})

    transport = httpx.MockTransport(handler)
    monkeypatch.setattr(http_api.httpx, "AsyncClient", lambda **kwargs: real_client(transport=transport, **kwargs))
    return recorded


@pytest.fixture
def vt_client(vt_calls: list[httpx.Request]) -> Generator[TestClient]:
    with TestClient(create_app(_vt_settings())) as client:
        yield client


def test_vt_disabled_returns_503() -> None:
    with TestClient(create_app(_vt_settings(enabled=False))) as client:
        assert client.get("/vt/domain", params={"domain": "example.com"}).status_code == 503


def test_vt_decodes_base64_key_and_sends_x_apikey_header(vt_client: TestClient, vt_calls: list[httpx.Request]) -> None:
    resp = vt_client.get("/vt/domain", params={"domain": "example.com"})
    assert resp.status_code == 200
    assert resp.json() == {"data": {"id": "/api/v3/domains/example.com"}}
    assert vt_calls[-1].headers["x-apikey"] == RAW_VT_KEY


def test_vt_object_and_relationship_routes(vt_client: TestClient, vt_calls: list[httpx.Request]) -> None:
    assert vt_client.get("/vt/hash", params={"hash": "abc"}).status_code == 200
    assert vt_calls[-1].url.path == "/api/v3/files/abc"

    assert vt_client.get("/vt/hash-ttp", params={"hash": "abc"}).status_code == 200
    assert vt_calls[-1].url.path == "/api/v3/files/abc/behaviour_mitre_trees"

    assert (
        vt_client.get("/vt/ip-resolutions", params={"ip": "1.2.3.4", "limit": 10, "cursor": "nxt"}).status_code == 200
    )
    assert vt_calls[-1].url.path == "/api/v3/ip_addresses/1.2.3.4/resolutions"
    assert vt_calls[-1].url.params["limit"] == "10"
    assert vt_calls[-1].url.params["cursor"] == "nxt"

    target_url = "https://bad.example/path?a=1"
    assert vt_client.get("/vt/url", params={"url": target_url}).status_code == 200
    assert vt_calls[-1].url.path == f"/api/v3/urls/{url_id(target_url)}"
    assert "=" not in url_id(target_url)


@pytest.mark.asyncio
async def test_vt_healthcheck_returns_200_on_success_and_500_on_failure(
    vt_calls: list[httpx.Request],
) -> None:
    assert await vt_healthcheck(_vt_settings()) == 200
    assert vt_calls[-1].url.path == "/api/v3/domains/google.com"
    assert await vt_healthcheck(_vt_settings(key=base64.b64encode(b"wrong").decode())) == 500
