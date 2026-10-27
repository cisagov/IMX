from unittest.mock import AsyncMock

import pytest
from fastapi.testclient import TestClient

pytestmark = pytest.mark.integration


@pytest.mark.parametrize("sort", ["", "name", "-asc-string", "name-string", "name-asc-bool", "name-asc-string-extra"])
def test_invalid_bundle_sort_is_rejected_before_database_query(client: TestClient, monkeypatch, sort):
    search = AsyncMock()
    monkeypatch.setattr("controllers.bundles.search_docs", search)

    response = client.get("/bundles", params={"sort": sort, "from_": 0, "size": 10, "users": "alice", "query": ""})

    assert response.status_code == 400
    assert "Invalid bundle sort" in response.json()["message"]
    search.assert_not_awaited()
