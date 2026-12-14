"""Discovery must keep root metadata paired with its collections in either query mode."""

import asyncio
from unittest.mock import AsyncMock

import pytest
from starlette.requests import Request

from controllers import taxii

pytestmark = pytest.mark.unit


@pytest.mark.asyncio
@pytest.mark.parametrize("bulk_query", ["false", "true"])
async def test_connection_preserves_root_order_and_query_mode(monkeypatch, bulk_query):
    roots = ["https://taxii.example/slow/", "https://taxii.example/fast/"]
    conf = {"url": "https://taxii.example", "required": True, "bulk_query": bulk_query}
    request = Request({"type": "http", "headers": []})
    in_flight = 0
    peak_in_flight = 0

    async def fetch(*, conf, req, root_url, raise_status):
        nonlocal in_flight, peak_in_flight
        assert req is request
        in_flight += 1
        peak_in_flight = max(peak_in_flight, in_flight)
        await asyncio.sleep(0.01 if root_url == roots[0] else 0)
        in_flight -= 1
        return {"title": root_url, "collections": [{"title": "Reports", "id": root_url}]}

    monkeypatch.setattr(taxii, "discovery", AsyncMock(return_value={"api_roots": roots}))
    monkeypatch.setattr(taxii, "root_info", fetch)
    monkeypatch.setattr(taxii, "collections", fetch)

    result = await taxii.init_connect(conf, request)

    assert list(result["roots"]) == roots
    assert peak_in_flight == (1 if bulk_query == "false" else 2)
    for root in roots:
        assert result["roots"][root]["url"] == root
        assert result["roots"][root]["collections"]["Reports"]["id"] == root
