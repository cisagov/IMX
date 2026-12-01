from unittest.mock import AsyncMock, call

import pytest
from fastapi import HTTPException

from controllers.cui import post_server, server

pytestmark = pytest.mark.unit

_COLLECTION: dict = {"id": "collection-id", "title": "CUI"}


def _database(monkeypatch, **delete_behaviour) -> AsyncMock:
    """Stand in for the database, recording the order of the calls made to it."""
    database = AsyncMock()
    database.delete_index.configure_mock(**delete_behaviour)
    database.post_doc.return_value = {"result": "created"}
    monkeypatch.setattr("controllers.cui.delete_index", database.delete_index)
    monkeypatch.setattr("controllers.cui.post_doc", database.post_doc)
    return database


@pytest.mark.asyncio
async def test_saving_a_cui_destination_removes_the_previous_one_first(monkeypatch):
    database = _database(monkeypatch, return_value={"acknowledged": True})

    result = await post_server("root", _COLLECTION)

    assert result == {"result": "created"}
    assert database.mock_calls == [
        call.delete_index("groups"),
        call.post_doc("groups", {"api": "root", "collection": _COLLECTION}),
    ]


@pytest.mark.asyncio
async def test_the_first_cui_destination_is_saved_when_there_is_nothing_to_remove(monkeypatch):
    database = _database(monkeypatch, side_effect=HTTPException(status_code=404))

    await post_server("root", _COLLECTION)

    database.post_doc.assert_awaited_once_with("groups", {"api": "root", "collection": _COLLECTION})


@pytest.mark.asyncio
async def test_a_cui_destination_is_not_added_when_the_previous_one_cannot_be_removed(monkeypatch):
    database = _database(monkeypatch, side_effect=HTTPException(status_code=500))

    with pytest.raises(HTTPException):
        await post_server("root", _COLLECTION)

    database.post_doc.assert_not_awaited()


@pytest.mark.asyncio
async def test_reading_the_cui_destination_before_any_is_saved_gives_an_empty_list(monkeypatch):
    monkeypatch.setattr("controllers.cui.search_all_docs", AsyncMock(side_effect=HTTPException(status_code=404)))
    assert await server() == []

    monkeypatch.setattr("controllers.cui.search_all_docs", AsyncMock(side_effect=HTTPException(status_code=500)))
    with pytest.raises(HTTPException):
        await server()
