"""POST /taxii/query/stix forwards the TAXII paging header (X-TAXII-Date-Added-Last) used for AIS."""

import httpx
import pytest
from fastapi.testclient import TestClient

import api.taxii as taxii_api

DATE_ADDED_LAST = "2026-11-01T12:00:00.000Z"
PAYLOAD = {
    "target": "default",
    "query": "?limit=10",
    "root_url": "https://taxii.example/api1/",
    "col_id": "col-1",
}


def _mock_upstream(monkeypatch: pytest.MonkeyPatch, headers: dict) -> list[httpx.Request]:
    calls: list[httpx.Request] = []

    def handler(request: httpx.Request) -> httpx.Response:
        calls.append(request)
        return httpx.Response(200, json={"more": True, "objects": [{"id": "indicator--1"}]}, headers=headers)

    real_client = httpx.AsyncClient
    transport = httpx.MockTransport(handler)
    monkeypatch.setattr(taxii_api.httpx, "AsyncClient", lambda **kwargs: real_client(transport=transport, **kwargs))
    return calls


def test_query_stix_forwards_date_added_last_header(client: TestClient, monkeypatch: pytest.MonkeyPatch) -> None:
    calls = _mock_upstream(monkeypatch, {"X-TAXII-Date-Added-Last": DATE_ADDED_LAST})

    resp = client.post("/taxii/query/stix", json=PAYLOAD)

    assert resp.status_code == 200
    assert resp.headers["X-TAXII-Date-Added-Last"] == DATE_ADDED_LAST
    assert resp.json() == {"more": True, "objects": [{"id": "indicator--1"}]}
    assert str(calls[-1].url) == "https://taxii.example/api1/collections/col-1/objects/?limit=10"


def test_query_stix_omits_header_when_upstream_has_none(client: TestClient, monkeypatch: pytest.MonkeyPatch) -> None:
    _mock_upstream(monkeypatch, {})

    resp = client.post("/taxii/query/stix", json=PAYLOAD)

    assert resp.status_code == 200
    assert "X-TAXII-Date-Added-Last" not in resp.headers
