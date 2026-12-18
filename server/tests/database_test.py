import asyncio
import base64
import json
from unittest.mock import AsyncMock

import httpx
import pytest
from fastapi import HTTPException

from controllers.misp_submissions import get_misp_submissions
from controllers.taxii_submissions import (
    get_stats,
    get_submission_by_status_id,
    get_taxii_submissions,
    search_taxii_submissions,
)
from db.elasticsearch import ElasticSearchClient
from db.opensearch import OpenSearchClient

pytestmark = pytest.mark.unit


@pytest.mark.parametrize("client_type", [ElasticSearchClient, OpenSearchClient])
def test_database_http_response_is_decoded_and_paths_are_joined(monkeypatch, client_type):
    requests = []

    def respond(request):
        requests.append(request)
        return httpx.Response(200, json={"index": {"aliases": {}}})

    client_factory = httpx.AsyncClient
    monkeypatch.setattr(httpx, "AsyncClient", lambda: client_factory(transport=httpx.MockTransport(respond)))
    client = client_type()
    client._base_url = "https://search.example/"
    result = asyncio.run(client.get_aliases())
    assert result == {"index": {"aliases": {}}}
    assert str(requests[0].url) == "https://search.example/_aliases"


@pytest.mark.parametrize("client_type", [ElasticSearchClient, OpenSearchClient])
def test_database_transport_failures_preserve_error_contract(monkeypatch, client_type):
    def unavailable(request):
        raise httpx.ConnectError("unavailable", request=request)

    client_factory = httpx.AsyncClient
    monkeypatch.setattr(httpx, "AsyncClient", lambda: client_factory(transport=httpx.MockTransport(unavailable)))
    with pytest.raises(HTTPException) as error:
        asyncio.run(client_type().check())
    assert error.value.status_code == 500


@pytest.mark.parametrize("client_type", [ElasticSearchClient, OpenSearchClient])
@pytest.mark.parametrize("allow_empty", [False, True])
@pytest.mark.parametrize("status_code", [401, 403, 404, 503])
def test_missing_index_is_optional_only_for_requested_searches(monkeypatch, client_type, allow_empty, status_code):
    def respond(request):
        return httpx.Response(status_code, json={"error": "Index unavailable"})

    client_factory = httpx.AsyncClient
    monkeypatch.setattr(httpx, "AsyncClient", lambda: client_factory(transport=httpx.MockTransport(respond)))
    client = client_type()
    client._base_url = "https://search.example/"
    if allow_empty and status_code == 404:
        assert asyncio.run(client.search_docs("saved-bundles", {}, allow_empty=True)) is None
    else:
        with pytest.raises(HTTPException) as error:
            asyncio.run(client.search_docs("saved-bundles", {}, allow_empty=allow_empty))
        assert error.value.status_code == status_code


@pytest.mark.parametrize("client_type", [ElasticSearchClient, OpenSearchClient])
@pytest.mark.parametrize("suffix", ["", "_array"])
def test_database_pagination_consumes_decoded_search_pages(monkeypatch, client_type, suffix):
    search = AsyncMock(
        side_effect=[
            {"hits": {"hits": [{"_id": "one"}, {"_id": "two"}], "total": {"value": 3}}},
            {"hits": {"hits": [{"_id": "three"}], "total": {"value": 3}}},
        ]
    )
    client = client_type()
    monkeypatch.setattr(client, f"search_docs{suffix}", search)
    result = asyncio.run(getattr(client, f"search_all_docs{suffix}")("index", {}, 2))
    assert [hit["_id"] for hit in result] == ["one", "two", "three"]
    assert search.await_args_list[1].kwargs["from_"] == 2


def test_submission_pagination_uses_total_and_preserves_collection_ids(monkeypatch):
    search = AsyncMock(
        return_value={
            "hits": {
                "total": {"value": 12},
                "hits": [{"_source": {"res": '{"status": "pending"}', "collection": "collection-id"}}],
            }
        }
    )
    monkeypatch.setattr("controllers.misp_submissions.search_docs", search)
    result = asyncio.run(get_misp_submissions(10, "alice+bob"))
    assert result["hasMore"] is True
    assert result["data"] == [{"res": '{"status": "pending"}', "collection": "collection-id"}]
    assert search.await_args is not None
    assert search.await_args.args[1] == {"terms": {"term": "user.keyword", "arr": ["alice", "bob"]}}
    assert search.await_args.kwargs["from_"] == 10
    assert search.await_args.kwargs["size"] == 10

    monkeypatch.setattr("controllers.taxii_submissions.search_docs", search)
    result = asyncio.run(get_taxii_submissions(["alice"], 2))
    source = result["hits"][0]["_source"]
    assert source["res"] == {"status": "pending"}
    assert source["collection"] == "collection-id"


@pytest.mark.parametrize("client_type", [ElasticSearchClient, OpenSearchClient])
@pytest.mark.parametrize(
    ("status_code", "reason"),
    [
        (404, "no such index [submissions]"),
        (400, "No mapping found for [@created_timestamp] in order to sort on"),
    ],
)
def test_submission_page_is_empty_before_the_first_submission(monkeypatch, client_type, status_code, reason):
    def respond(request):
        return httpx.Response(status_code, json={"error": {"reason": reason}})

    client_factory = httpx.AsyncClient
    monkeypatch.setattr(httpx, "AsyncClient", lambda: client_factory(transport=httpx.MockTransport(respond)))
    client = client_type()
    client._base_url = "https://search.example/"
    monkeypatch.setattr("controllers.taxii_submissions.search_docs", client.search_docs)

    result = asyncio.run(get_taxii_submissions(["alice"], 1))
    assert result["hits"] == []
    assert result["total"]["value"] == 0


def test_submission_by_status_id_returns_parsed_source_or_404(monkeypatch):
    search = AsyncMock(
        return_value={"hits": {"hits": [{"_id": "doc-1", "_source": {"res": '{"id": "s-1"}', "docName": "a"}}]}}
    )
    monkeypatch.setattr("controllers.taxii_submissions.search_docs", search)
    assert asyncio.run(get_submission_by_status_id("s-1")) == {"res": {"id": "s-1"}, "docName": "a"}
    assert search.await_args is not None
    assert search.await_args.args[1] == {"wildcard": {"url.keyword": "*s-1*"}}

    search.return_value = {"hits": {"hits": []}}
    with pytest.raises(HTTPException) as error:
        asyncio.run(get_submission_by_status_id("missing"))
    assert error.value.status_code == 404


def test_submission_search_is_limited_to_the_user(monkeypatch):
    search = AsyncMock(return_value={"hits": {"hits": [{"_source": {"res": '{"id": "s-1"}', "docName": "a"}}]}})
    monkeypatch.setattr("controllers.taxii_submissions.search_docs", search)
    wildcard = {"docName.keyword": {"value": "*a*", "case_insensitive": True}}
    query = base64.b64encode(json.dumps({"user.keyword": "bob", "wildcard": wildcard}).encode()).decode()

    result = asyncio.run(search_taxii_submissions("alice", query))
    assert result["hits"][0]["_source"] == {"res": {"id": "s-1"}, "docName": "a"}
    assert search.await_args is not None
    assert search.await_args.args[1] == {"wildcard": wildcard, "user.keyword": "alice"}

    with pytest.raises(HTTPException) as error:
        asyncio.run(search_taxii_submissions("alice", "not base64 json"))
    assert error.value.status_code == 400


def test_submission_statistics_use_database_json_fields(monkeypatch):
    aggregate = AsyncMock(
        return_value={
            "status_resp": {
                "hits": {"total": {"value": 6}},
                "aggregations": {"by_status": {"buckets": [{"key": "complete", "doc_count": 4}]}},
            },
            "date_resp": {
                "aggregations": {"by_day": {"buckets": [{"key_as_string": "2026-10-08", "doc_count": 2}]}},
            },
        }
    )
    monkeypatch.setattr("controllers.taxii_submissions.aggregate_docs", aggregate)
    assert asyncio.run(get_stats("alice")) == {
        "total": 6,
        "day": [{"date": "2026-10-08", "count": 2}],
        "status": {"complete": 4, "pending": 0, "unknown": 2},
    }
