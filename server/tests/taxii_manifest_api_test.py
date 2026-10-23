from unittest.mock import AsyncMock
from urllib.parse import parse_qs, urlencode, urlsplit

import pytest
from starlette.requests import Request

from api.taxii import manifests

pytestmark = pytest.mark.unit


@pytest.mark.asyncio
@pytest.mark.parametrize("trailing_slash", ["", "/"])
@pytest.mark.parametrize("timestamp", [None, "2026-10-08T14:15:16+00:00"])
async def test_manifest_api_uses_metadata_endpoint_and_preserves_query_values(monkeypatch, trailing_slash, timestamp):
    envelope = {
        "objects": [
            {
                "id": "indicator--example",
                "date_added": "2026-10-08T14:15:17Z",
                "version": "2026-10-08T14:15:17Z",
                "media_type": "application/stix+json;version=2.1",
            }
        ]
    }
    send = AsyncMock(return_value=envelope)
    monkeypatch.setattr("api.taxii._request", send)
    request = Request({"type": "http", "headers": []})
    config = {"url": "https://taxii.example", "auth": "none"}
    params = "?" + urlencode({"added_after": timestamp, "limit": 64}) if timestamp else ""

    result = await manifests(
        config, request, "https://taxii.example/api/collections/", "collection-id" + trailing_slash, params
    )

    assert result is envelope
    expected_url = "https://taxii.example/api/collections/collection-id/manifest/" + params
    send.assert_awaited_once_with("get", expected_url, config, request)
    assert parse_qs(urlsplit(expected_url).query) == (
        {"added_after": [timestamp], "limit": ["64"]} if timestamp else {}
    )
