from typing import Any

from fastapi import HTTPException

from db import delete_index, post_doc, search_all_docs

_INDEX: str = "groups"


async def server() -> Any:
    """The saved destination for CUI marking definitions, or nothing when none has been saved."""
    try:
        return await search_all_docs(_INDEX, {}, 64, 0, {})
    except HTTPException as exc:
        if exc.status_code == 404:
            return []
        raise


async def post_server(api: str, collection: dict) -> dict:
    """Save the destination for CUI marking definitions. It replaces the one saved before, so only one is kept."""
    await _delete_saved()

    return await post_doc(_INDEX, {"api": api, "collection": collection})


async def delete_server() -> dict:
    return await delete_index(_INDEX)


async def _delete_saved() -> None:
    try:
        await delete_index(_INDEX)
    except HTTPException as exc:
        if exc.status_code != 404:
            raise
