import logging

import httpx
import pytest
from fastapi import HTTPException

import api.http as http_api
from api.http import ApiKeyAuth, BearerAuth, request
from startup.env import Settings
from startup.logging import _configure_logger

pytestmark = pytest.mark.unit


def _mock_transport(monkeypatch: pytest.MonkeyPatch, handler) -> list[httpx.Request]:
    calls: list[httpx.Request] = []
    real_client = httpx.AsyncClient

    def wrapped(req: httpx.Request) -> httpx.Response:
        calls.append(req)
        return handler(req)

    transport = httpx.MockTransport(wrapped)
    monkeypatch.setattr(http_api.httpx, "AsyncClient", lambda **kwargs: real_client(transport=transport, **kwargs))
    return calls


@pytest.mark.asyncio
async def test_request_returns_json_and_applies_bearer_auth(monkeypatch: pytest.MonkeyPatch) -> None:
    calls = _mock_transport(monkeypatch, lambda _req: httpx.Response(200, json={"ok": True}))

    result = await request(
        method="get",
        url="https://api.example/items",
        verify=True,
        headers={"Accept": "application/json"},
        auth=BearerAuth("secret-token"),
        params={"limit": 5},
    )

    assert result == {"ok": True}
    assert calls[0].headers["Authorization"] == "Bearer secret-token"
    assert calls[0].url.params["limit"] == "5"


@pytest.mark.asyncio
async def test_request_applies_custom_api_key_header(monkeypatch: pytest.MonkeyPatch) -> None:
    calls = _mock_transport(monkeypatch, lambda _req: httpx.Response(200, json={"ok": True}))

    await request(
        method="get",
        url="https://api.example/items",
        verify=True,
        headers={},
        auth=ApiKeyAuth("my-key", header_name="x-apikey"),
    )

    assert calls[0].headers["x-apikey"] == "my-key"


@pytest.mark.asyncio
@pytest.mark.parametrize("status_code", [200, 204])
async def test_request_handles_empty_body_with_and_without_headers(
    monkeypatch: pytest.MonkeyPatch, status_code: int
) -> None:
    _mock_transport(monkeypatch, lambda _req: httpx.Response(status_code, content=b"", headers={"X-Custom": "val"}))

    body = await request(method="delete", url="https://api.example/item", verify=True, headers={})
    assert body == {}

    body_with_headers, headers = await request(
        method="delete", url="https://api.example/item", verify=True, headers={}, include_headers=True
    )
    assert body_with_headers == {}
    assert headers["X-Custom"] == "val"


@pytest.mark.asyncio
@pytest.mark.parametrize(
    ("upstream_status", "expected_status", "expected_detail"),
    [
        (401, 401, "Unauthenticated at: https://api.example/err"),
        (403, 403, "Unauthorized at: https://api.example/err"),
        (404, 404, "Resource not found at: https://api.example/err"),
        (503, 503, "An error occurred while requesting: https://api.example/err"),
    ],
)
async def test_request_maps_http_status_errors(
    monkeypatch: pytest.MonkeyPatch, upstream_status: int, expected_status: int, expected_detail: str
) -> None:
    _mock_transport(monkeypatch, lambda _req: httpx.Response(upstream_status, text="upstream error"))

    with pytest.raises(HTTPException) as exc_info:
        await request(method="get", url="https://api.example/err", verify=True, headers={})

    assert exc_info.value.status_code == expected_status
    assert exc_info.value.detail == expected_detail


@pytest.mark.asyncio
async def test_request_maps_connection_error_to_500(monkeypatch: pytest.MonkeyPatch) -> None:
    def raise_connect_error(req: httpx.Request) -> httpx.Response:
        raise httpx.ConnectError("connection refused", request=req)

    _mock_transport(monkeypatch, raise_connect_error)

    with pytest.raises(HTTPException) as exc_info:
        await request(method="get", url="https://api.example/down", verify=True, headers={})

    assert exc_info.value.status_code == 500
    assert exc_info.value.detail == "An error occurred while requesting: https://api.example/down"


@pytest.mark.asyncio
async def test_request_maps_invalid_json_to_502(monkeypatch: pytest.MonkeyPatch) -> None:
    _mock_transport(monkeypatch, lambda _req: httpx.Response(200, content=b"not-json"))

    with pytest.raises(HTTPException) as exc_info:
        await request(method="get", url="https://api.example/bad-json", verify=True, headers={})

    assert exc_info.value.status_code == 502
    assert exc_info.value.detail == "Returned an unexpected response at: https://api.example/bad-json"


@pytest.mark.asyncio
async def test_request_logs_empty_httpx_error_and_cause_chain_at_error_level(
    monkeypatch: pytest.MonkeyPatch, caplog: pytest.LogCaptureFixture
) -> None:
    def raise_timeout(req: httpx.Request) -> httpx.Response:
        raise httpx.ReadTimeout("", request=req) from TimeoutError("timed out")

    _mock_transport(monkeypatch, raise_timeout)

    with caplog.at_level(logging.INFO, logger="imx.console"):
        with pytest.raises(HTTPException) as exc_info:
            await request(method="get", url="https://api.example/slow", verify=True, headers={})

    assert exc_info.value.status_code == 500
    error_messages = [rec.message for rec in caplog.records if rec.levelno == logging.ERROR]
    assert any("ReadTimeout <- TimeoutError: timed out" in msg for msg in error_messages)


@pytest.mark.asyncio
async def test_request_logs_empty_upstream_error_body_with_reason_phrase(
    monkeypatch: pytest.MonkeyPatch, caplog: pytest.LogCaptureFixture
) -> None:
    _mock_transport(monkeypatch, lambda _req: httpx.Response(500, content=b""))

    with caplog.at_level(logging.INFO, logger="imx.console"):
        with pytest.raises(HTTPException) as exc_info:
            await request(method="get", url="https://api.example/fail", verify=True, headers={})

    assert exc_info.value.status_code == 500
    error_messages = [rec.message for rec in caplog.records if rec.levelno == logging.ERROR]
    assert any("500 Internal Server Error" in msg for msg in error_messages)


@pytest.mark.asyncio
async def test_request_logs_4xx_message_at_warning_level(
    monkeypatch: pytest.MonkeyPatch, caplog: pytest.LogCaptureFixture
) -> None:
    _mock_transport(monkeypatch, lambda _req: httpx.Response(401, text="bad credentials"))

    with caplog.at_level(logging.INFO, logger="imx.console"):
        with pytest.raises(HTTPException) as exc_info:
            await request(method="get", url="https://api.example/unauth", verify=True, headers={})

    assert exc_info.value.status_code == 401
    warning_messages = [rec.message for rec in caplog.records if rec.levelno == logging.WARNING]
    assert any("bad credentials" in msg for msg in warning_messages)


@pytest.mark.asyncio
async def test_request_logs_unexpected_exception_before_reraising(
    monkeypatch: pytest.MonkeyPatch, caplog: pytest.LogCaptureFixture
) -> None:
    def raise_unexpected(_req: httpx.Request) -> httpx.Response:
        raise RuntimeError("boom")

    _mock_transport(monkeypatch, raise_unexpected)

    with caplog.at_level(logging.INFO, logger="imx.console"):
        with pytest.raises(RuntimeError, match="boom"):
            await request(method="get", url="https://api.example/crash", verify=True, headers={})

    error_messages = [rec.message for rec in caplog.records if rec.levelno == logging.ERROR]
    assert any("RuntimeError: boom" in msg for msg in error_messages)


@pytest.mark.asyncio
async def test_httpx_request_logs_are_demoted_to_debug(
    monkeypatch: pytest.MonkeyPatch, capsys: pytest.CaptureFixture[str]
) -> None:
    _mock_transport(monkeypatch, lambda _req: httpx.Response(200, json={"ok": True}))
    root_logger = logging.getLogger()
    saved_handlers = list(root_logger.handlers)
    saved_level = root_logger.level
    httpx_logger = logging.getLogger("httpx")
    saved_filters = list(httpx_logger.filters)
    try:
        _configure_logger(Settings(log_level="INFO", config={"taxii_servers": {}}))
        await request(method="get", url="https://api.example/items", verify=True, headers={})
        info_out = capsys.readouterr().out
        assert "httpx:" not in info_out
        assert "OUTBOUND API get https://api.example/items -> 200" in info_out

        _configure_logger(Settings(log_level="DEBUG", config={"taxii_servers": {}}))
        await request(method="get", url="https://api.example/items", verify=True, headers={})
        debug_out = capsys.readouterr().out
        assert "[DEBUG] httpx: HTTP Request: GET https://api.example/items" in debug_out
    finally:
        root_logger.handlers = saved_handlers
        root_logger.setLevel(saved_level)
        httpx_logger.filters = saved_filters
