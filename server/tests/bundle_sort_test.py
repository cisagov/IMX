from unittest.mock import AsyncMock

import pytest
from fastapi.testclient import TestClient

pytestmark = pytest.mark.integration


@pytest.mark.parametrize(
    ("sort", "expected"),
    [
        ("na", {"@created_timestamp": "desc"}),
        ("name-asc-string", {"name.keyword": "asc"}),
        ("name-desc-string", {"name.keyword": "desc"}),
        ("name-asc", {"name.keyword": "asc"}),
        ("reportNo-desc-number", {"reportNo": "desc"}),
        ("reportNo-asc", {"reportNo": "asc"}),
        ("created-asc-string", {"created": "asc"}),
        ("modified-desc-date", {"modified": "desc"}),
    ],
)
def test_bundle_sort_uses_stored_field_and_requested_direction(client: TestClient, monkeypatch, sort, expected):
    result = {"hits": {"hits": [], "total": {"value": 0}}}
    search = AsyncMock(return_value=result)
    monkeypatch.setattr("controllers.bundles.search_docs", search)

    response = client.get("/bundles", params={"sort": sort, "from_": 2, "size": 10, "users": "alice+bob", "query": ""})

    assert response.status_code == 200
    assert response.json() == {"data": result}
    search.assert_awaited_once_with(
        "saved-bundles", {"terms": {"term": "user.keyword", "arr": ["alice", "bob"]}}, from_=2, size=10, sort=expected
    )


@pytest.mark.parametrize("sort", ["", "name", "-asc-string", "name-string", "name-asc-bool", "name-asc-string-extra"])
def test_invalid_bundle_sort_is_rejected_before_database_query(client: TestClient, monkeypatch, sort):
    search = AsyncMock()
    monkeypatch.setattr("controllers.bundles.search_docs", search)

    response = client.get("/bundles", params={"sort": sort, "from_": 0, "size": 10, "users": "alice", "query": ""})

    assert response.status_code == 400
    assert "Invalid bundle sort" in response.json()["message"]
    search.assert_not_awaited()
