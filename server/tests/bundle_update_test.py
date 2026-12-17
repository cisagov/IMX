from unittest.mock import AsyncMock

import pytest
from fastapi.testclient import TestClient

pytestmark = pytest.mark.integration


def test_overwriting_a_bundle_stores_objects_as_json_text_like_a_new_bundle(client: TestClient, monkeypatch):
    stored = {"name": "report", "bundle": "[]", "new_version_objects": "[]", "user": "alice"}
    update = AsyncMock(return_value={"result": "updated"})
    monkeypatch.setattr("controllers.bundles.get_doc", AsyncMock(return_value=stored))
    monkeypatch.setattr("controllers.bundles.update_doc", update)
    objects = [{"type": "indicator", "id": "indicator--1"}]

    response = client.put(
        "/bundles",
        json={"doc_id": "doc-1", "bundle": {"bundle": objects, "new_version_objects": ["indicator--1"], "tlp": "red"}},
    )

    assert response.status_code == 200
    update.assert_awaited_once_with(
        "saved-bundles",
        "doc-1",
        {
            "name": "report",
            "bundle": '[{"type": "indicator", "id": "indicator--1"}]',
            "new_version_objects": '["indicator--1"]',
            "user": "alice",
            "tlp": "red",
        },
    )


def test_updating_a_bundle_keeps_already_serialized_objects_unchanged(client: TestClient, monkeypatch):
    update = AsyncMock(return_value={"result": "updated"})
    monkeypatch.setattr("controllers.bundles.get_doc", AsyncMock(return_value={"name": "report"}))
    monkeypatch.setattr("controllers.bundles.update_doc", update)

    response = client.put("/bundles", json={"doc_id": "doc-1", "bundle": {"name": "renamed", "bundle": "[]"}})

    assert response.status_code == 200
    update.assert_awaited_once_with("saved-bundles", "doc-1", {"name": "renamed", "bundle": "[]"})
