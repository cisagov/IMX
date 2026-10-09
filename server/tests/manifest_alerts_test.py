from types import SimpleNamespace
from unittest.mock import AsyncMock
from urllib.parse import parse_qs

import pytest
from starlette.requests import Request

from controllers.manifests import manifest_alert_search
from startup.env import Settings

pytestmark = pytest.mark.unit


def _subscription(sub_id, server):
    return {
        "_id": sub_id,
        "_source": {"taxiiServer": server, "sub": {"apiRootPath": "root", "collection": sub_id}},
    }


def _request():
    settings = Settings(
        config={
            "taxii_servers": {"first": {"url": "https://first.example"}, "second": {"url": "https://second.example"}}
        }
    )
    return Request({"type": "http", "headers": [], "app": SimpleNamespace(state=SimpleNamespace(settings=settings))})


@pytest.mark.asyncio
async def test_manifest_query_keeps_filtered_subscriptions_with_their_server_and_url(monkeypatch):
    subs = [
        _subscription("new-before", "unknown"),
        _subscription("existing-first", "first"),
        _subscription("new-between", "unknown"),
        _subscription("existing-second", "second"),
    ]
    previous = [{"_source": {"subs": [subs[1], subs[3]]}}]
    urls = ["https://first.example/root/collections/first", "https://second.example/root/collections/second"]
    discover = AsyncMock(return_value=urls)
    fetch = AsyncMock(side_effect=[{"objects": [{"id": "first"}]}, {"objects": [{"id": "second"}]}])
    monkeypatch.setattr("controllers.manifests.fetch_collection_urls", discover)
    monkeypatch.setattr("controllers.manifests.manifests", fetch)
    request = _request()
    timestamp = "2026-10-08T14:15:16+00:00"

    result = await manifest_alert_search(subs, previous, timestamp, request)

    assert result == [{"objects": [{"id": "first"}]}, {"objects": [{"id": "second"}]}]
    assert discover.await_args is not None
    queries = discover.await_args.args[0]
    assert [query["id"] for query in queries] == ["existing-first", "existing-second"]
    for query, call, url in zip(queries, fetch.await_args_list, urls, strict=True):
        assert query["root"] == "root"
        assert query["req"] is request
        assert call.kwargs["req"] is request
        assert call.kwargs["conf"] is query["conf"]
        assert call.kwargs["collection_url"] == url
        assert url.startswith(query["conf"]["url"])
        assert parse_qs(call.kwargs["params"].removeprefix("?")) == {"added_after": [timestamp], "limit": ["64"]}


@pytest.mark.asyncio
@pytest.mark.parametrize("previous", [[], [{"_source": {"subs": []}}]])
async def test_manifest_search_skips_new_subscriptions(monkeypatch, previous):
    discover = AsyncMock(return_value=[])
    fetch = AsyncMock()
    monkeypatch.setattr("controllers.manifests.fetch_collection_urls", discover)
    monkeypatch.setattr("controllers.manifests.manifests", fetch)

    result = await manifest_alert_search(
        [_subscription("new", "unknown")], previous, "2026-10-08T00:00:00Z", _request()
    )

    assert result == []
    discover.assert_awaited_once_with([])
    fetch.assert_not_awaited()
