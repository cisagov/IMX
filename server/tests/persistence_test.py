from unittest.mock import AsyncMock, Mock

import pytest
from fastapi.testclient import TestClient

pytestmark = pytest.mark.integration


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
