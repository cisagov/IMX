"""Connecting keeps root metadata paired with its collections, and shows a caller only what they may use."""

import asyncio
from unittest.mock import AsyncMock

import pytest
from fastapi import HTTPException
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
        return {"title": root_url, "collections": [{"title": "Reports", "id": root_url, "can_read": True}]}

    monkeypatch.setattr(taxii, "discovery", AsyncMock(return_value={"api_roots": roots}))
    monkeypatch.setattr(taxii, "root_info", fetch)
    monkeypatch.setattr(taxii, "collections", fetch)

    result = await taxii.init_connect(conf, request)

    assert list(result["roots"]) == roots
    assert peak_in_flight == (1 if bulk_query == "false" else 2)
    for root in roots:
        assert result["roots"][root]["url"] == root
        assert result["roots"][root]["collections"]["Reports"]["id"] == root


def _collection(id: str, can_read: bool, can_write: bool) -> dict:
    return {"id": id, "title": id, "can_read": can_read, "can_write": can_write}


def _serve(monkeypatch, collections_by_root: dict) -> list[str]:
    """Stand in for a TAXII server with the given collections per API root. Returns the root URLs requested."""
    requested: list[str] = []

    async def root_info(*, conf, req, root_url, raise_status):
        requested.append(root_url)
        return {"title": root_url.rstrip("/").split("/")[-1]}

    async def collections(*, conf, req, root_url, raise_status):
        found = collections_by_root[root_url]
        if isinstance(found, Exception):
            if raise_status:
                raise found
            return None
        return {"collections": found}

    monkeypatch.setattr(taxii, "discovery", AsyncMock(return_value={"api_roots": list(collections_by_root)}))
    monkeypatch.setattr(taxii, "root_info", root_info)
    monkeypatch.setattr(taxii, "collections", collections)
    return requested


@pytest.mark.asyncio
async def test_connection_to_a_standard_server_keeps_what_the_collections_say_the_caller_may_use(monkeypatch):
    base = "https://taxii.example"
    _serve(
        monkeypatch,
        {
            f"{base}/mixed/": [
                _collection("read", True, False),
                _collection("write", False, True),
                _collection("neither", False, False),
                {"id": "unspecified", "title": "unspecified"},
            ],
            f"{base}/nothing/": [_collection("neither", False, False)],
            f"{base}/refused/": HTTPException(status_code=403),
        },
    )
    permissions = AsyncMock()
    monkeypatch.setattr(taxii, "permissions", permissions)

    result = await taxii.init_connect({"url": base, "required": []}, Request({"type": "http", "headers": []}))

    permissions.assert_not_called()
    assert list(result["roots"]) == ["mixed"]
    assert list(result["roots"]["mixed"]["collections"]) == ["read", "write"]
    assert result["api_roots"] == [f"{base}/mixed/"]


@pytest.mark.asyncio
@pytest.mark.parametrize("status_code", [401, 403, 404])
async def test_connection_to_a_standard_server_skips_a_root_that_fails(monkeypatch, status_code):
    base = "https://taxii.example"
    _serve(
        monkeypatch,
        {
            f"{base}/broken/": HTTPException(status_code=status_code),
            f"{base}/working/": [_collection("read", True, False)],
        },
    )

    result = await taxii.init_connect({"url": base, "required": []}, Request({"type": "http", "headers": []}))

    assert list(result["roots"]) == ["working"]
    assert result["api_roots"] == [f"{base}/working/"]


@pytest.mark.asyncio
async def test_connection_to_an_imx_server_keeps_what_the_permissions_grant(monkeypatch):
    base = "https://taxii.example"
    requested = _serve(
        monkeypatch,
        {
            # The flags a collection carries here are its own settings, not the caller's access.
            f"{base}/granted/": [
                _collection("read", True, True),
                _collection("write", True, True),
                _collection("ungranted", True, True),
            ],
            f"{base}/ungranted/": [_collection("read", True, True)],
        },
    )
    monkeypatch.setattr(
        taxii,
        "permissions",
        AsyncMock(
            return_value=[
                {
                    "api-root": "granted",
                    "collections": [_collection("read", True, False), _collection("write", False, True)],
                }
            ]
        ),
    )

    conf = {"url": base, "required": [], "admin_version": "v1.0"}
    result = await taxii.init_connect(conf, Request({"type": "http", "headers": []}))

    assert requested == [f"{base}/granted/"]
    assert list(result["roots"]) == ["granted"]
    granted = result["roots"]["granted"]["collections"]
    assert {id: (c["can_read"], c["can_write"]) for id, c in granted.items()} == {
        "read": (True, False),
        "write": (False, True),
    }
    assert result["api_roots"] == [f"{base}/granted/"]
