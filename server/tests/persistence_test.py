import json
from unittest.mock import AsyncMock, Mock

import pytest
from fastapi import HTTPException
from fastapi.testclient import TestClient

pytestmark = pytest.mark.integration


@pytest.mark.parametrize(
    ("search_result", "report_no"),
    [
        (None, 1),
        ({"hits": {"hits": []}}, 1),
        ({"hits": {"hits": [{"_source": {"reportNo": 12}}]}}, 13),
    ],
)
def test_create_bundle_persists_payload_and_increments_report_number(
    client: TestClient, monkeypatch, search_result, report_no
):
    search = AsyncMock(return_value=search_result)
    write = AsyncMock(return_value={"_id": "saved-id", "result": "created"})
    monkeypatch.setattr("controllers.bundles.search_docs", search)
    monkeypatch.setattr("controllers.bundles.post_doc", write)
    payload = {
        "bundle": [{"type": "indicator", "id": "indicator--one"}],
        "new_version_objects": ["indicator--one"],
        "publication_server": "server",
        "publication_root": "root",
        "publication_status": "unpublished",
        "name": "Report",
        "tlp": "TLP:CLEAR",
        "submission_id": "",
        "internal_status": "draft",
        "created": "2026-10-08T12:00:00Z",
        "modified": "2026-10-08T12:00:00Z",
    }

    response = client.post("/bundles", json=payload)

    assert response.status_code == 200
    assert response.json() == {"_id": "saved-id", "result": "created"}
    search.assert_awaited_once_with(
        "saved-bundles", {}, from_=0, size=1, sort={"@created_timestamp": "desc"}, allow_empty=True
    )
    assert write.await_args is not None
    index, document = write.await_args.args
    assert index == "saved-bundles"
    assert document["reportNo"] == report_no
    assert document["user"] == "anonymous"
    assert json.loads(document["bundle"]) == payload["bundle"]
    assert json.loads(document["new_version_objects"]) == payload["new_version_objects"]
    assert document["publicationServer"] == payload["publication_server"]
    assert document["publicationRoot"] == payload["publication_root"]
    assert document["publicationStatus"] == payload["publication_status"]
    assert document["submissionID"] == payload["submission_id"]
    for key in ["name", "tlp", "internal_status", "created", "modified"]:
        assert document[key] == payload[key]


@pytest.mark.parametrize("publication_status", ["pending", "complete", "unknown"])
def test_publish_persists_successful_submission_before_returning(client: TestClient, monkeypatch, publication_status):
    published = {"id": "status-id", "status": publication_status}
    publish = AsyncMock(return_value=published)
    write = AsyncMock(return_value={"result": "created"})
    monkeypatch.setattr("controllers.taxii.publish", publish)
    monkeypatch.setattr("controllers.taxii_submissions.post_doc", write)

    response = client.post(
        "/taxii/publish",
        json={
            "bundle": {"type": "bundle", "objects": []},
            "target": "default",
            "root_url": "https://taxii.example/root/",
            "col_id": "collection-id",
            "doc_name": "Report",
        },
    )

    assert response.status_code == 200
    assert response.json() == published
    if publication_status == "unknown":
        write.assert_not_awaited()
    else:
        write.assert_awaited_once()
        assert write.await_args is not None
        index, document = write.await_args.args
        assert index == "submissions"
        assert json.loads(document.pop("res")) == published
        assert document.pop("@created_timestamp")
        assert document == {
            "taxiiServer": "https://taxii.example",
            "root": "root",
            "collection": "collection-id",
            "url": "https://taxii.example/root/status/status-id/",
            "user": "anonymous",
            "docName": "Report",
            "status": publication_status,
        }


def test_publish_returns_persistence_failure_before_success(client: TestClient, monkeypatch):
    monkeypatch.setattr("controllers.taxii.publish", AsyncMock(return_value={"id": "status-id", "status": "pending"}))
    write = AsyncMock(side_effect=HTTPException(status_code=503, detail="Database unavailable"))
    monkeypatch.setattr("controllers.taxii_submissions.post_doc", write)

    response = client.post(
        "/taxii/publish",
        json={
            "bundle": {"objects": []},
            "target": "default",
            "root_url": "https://taxii.example/root/",
            "col_id": "collection-id",
            "doc_name": "Report",
        },
    )

    assert response.status_code == 503
    assert response.json()["message"] == "Database unavailable"


@pytest.mark.parametrize(
    ("poll", "status", "should_update"),
    [(True, "complete", True), (False, "complete", False), (True, "pending", False)],
)
def test_status_poll_updates_saved_submission_on_completion(
    client: TestClient, monkeypatch, poll, status, should_update
):
    completed = {"id": "status-id", "status": status, "success_count": 2}
    monkeypatch.setattr("controllers.taxii.status", AsyncMock(return_value=completed))
    source = {"user": "alice", "docName": "Report", "status": "pending", "res": '{"status":"pending"}'}
    search = AsyncMock(return_value={"hits": {"hits": [{"_id": "submission-id", "_source": source}]}})
    write = AsyncMock(return_value={"result": "updated"})
    monkeypatch.setattr("controllers.taxii_submissions.search_docs", search)
    monkeypatch.setattr("controllers.taxii_submissions.update_doc", write)

    response = client.get(
        "/taxii/status",
        params={"target": "default", "root_url": "https://taxii.example/root/", "status_id": "status-id", "poll": poll},
    )

    assert response.status_code == 200
    assert response.json() == completed
    if should_update:
        search.assert_awaited_once_with(
            "submissions", {"wildcard": {"url.keyword": "*status-id*"}}, from_=0, size=1, sort={}
        )
        write.assert_awaited_once_with("submissions", "submission-id", source)
        assert source["user"] == "alice"
        assert source["status"] == "complete"
        assert json.loads(source["res"]) == completed
    else:
        search.assert_not_awaited()
        write.assert_not_awaited()


def test_completed_status_without_saved_submission_skips_update(client: TestClient, monkeypatch):
    monkeypatch.setattr("controllers.taxii.status", AsyncMock(return_value={"id": "status-id", "status": "complete"}))
    monkeypatch.setattr("controllers.taxii_submissions.search_docs", AsyncMock(return_value={"hits": {"hits": []}}))
    write = AsyncMock()
    monkeypatch.setattr("controllers.taxii_submissions.update_doc", write)

    response = client.get(
        "/taxii/status",
        params={"target": "default", "root_url": "https://taxii.example/root/", "status_id": "status-id", "poll": True},
    )

    assert response.status_code == 200
    write.assert_not_awaited()


def test_alert_list_uses_query_pagination_and_returns_hits_envelope(client: TestClient, monkeypatch):
    hits = {"total": {"value": 3}, "hits": [{"_id": "alert-id", "_source": {"read": False}}]}
    search = AsyncMock(return_value={"hits": hits})
    monkeypatch.setattr("controllers.alerts.search_docs", search)

    response = client.get("/alerts", params={"from_": 2, "size": 1})

    assert response.status_code == 200
    assert response.json() == hits
    search.assert_awaited_once_with(
        "user-data-anonymous", {"feature.keyword": "alert"}, from_=2, size=1, sort={"@created_timestamp": "desc"}
    )


def test_unread_alerts_uses_new_route_and_authenticated_index(client: TestClient, monkeypatch):
    result = {"hits": {"total": {"value": 0}, "hits": []}}
    unread = AsyncMock(return_value=result)
    monkeypatch.setattr("endpoints.alerts.get_unread_alerts", unread)

    response = client.get("/alerts/unread")

    assert response.status_code == 200
    assert response.json() == result
    assert unread.await_args is not None
    assert unread.await_args.args[:2] == ("user-data-anonymous", {"username": "anonymous", "roles": ["imx-admin"]})


@pytest.mark.parametrize("already_read", [False, True])
def test_mark_alert_read_is_idempotent_and_uses_authenticated_index(
    basic_client: TestClient, monkeypatch, already_read
):
    document = {"read": already_read, "feature": "alert", "title": "Stored alert"}
    get = AsyncMock(return_value=document)
    write = AsyncMock(return_value={"result": "updated"})
    monkeypatch.setattr("controllers.alerts.get_doc", get)
    monkeypatch.setattr("controllers.alerts.update_doc", write)

    response = basic_client.put(
        "/alerts", json={"doc_id": "alert-id", "doc": {"title": "Client value"}}, auth=("testadmin", "testpass")
    )

    assert response.status_code == 200
    assert response.json() == {"data": {"result": "updated"}}
    get.assert_awaited_once_with("user-data-testadmin", "alert-id")
    write.assert_awaited_once_with(
        "user-data-testadmin", "alert-id", {"read": True, "feature": "alert", "title": "Stored alert"}
    )


def test_logging_payload_forwards_dictionary_and_authenticated_identity(basic_client: TestClient, monkeypatch):
    forward = Mock()
    monkeypatch.setattr("endpoints.logger.log_forward", forward)
    log = {
        "reqUrl": "/bundles",
        "reqBody": "{}",
        "reqMethod": "GET",
        "reqHeaders": "{}",
        "origin": "client",
        "authType": "basic",
        "user": "claimed-user",
        "resStatus": 200,
        "resTime": "12ms",
    }

    response = basic_client.post(
        "/logging",
        json={"target": "imx", "log": log},
        headers={"X-Request-ID": "request-id"},
        auth=("testadmin", "testpass"),
    )

    assert response.status_code == 200
    assert response.json() == {"message": "Log posted"}
    forward.assert_called_once_with("imx", {**log, "resBody": None, "resMessage": None}, "request-id", "testadmin")
