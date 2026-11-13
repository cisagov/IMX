from typing import Any

from db import delete_index, post_doc, search_all_docs, search_docs

_INDEX: str = "groups"


async def server() -> Any:
    return await search_all_docs(_INDEX, {}, 64, 0, {})


async def post_server(api: str, collection: dict) -> dict:
    doc: dict = {"api": api, "collection": collection}

    most_recent = await search_docs(_INDEX, {}, from_=0, size=1, sort={"@created_timestamp": "desc"}, allow_empty=True)
    hits = most_recent["hits"]["hits"] if most_recent is not None else []
    previous_report_no = hits[0]["_source"]["reportNo"] if hits else 0
    doc["reportNo"] = previous_report_no + 1

    return await post_doc(_INDEX, doc)


async def delete_server() -> dict:
    return await delete_index(_INDEX)
