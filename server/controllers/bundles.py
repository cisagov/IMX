import asyncio
import base64
import json
from datetime import datetime

from fastapi import HTTPException

from db import delete_doc, get_doc, post_doc, search_docs, update_doc

_INDEX = "saved-bundles"
# Stored as JSON text.
_JSON_FIELDS = ("bundle", "new_version_objects")


def _get_sort_obj(sort: str) -> list:
    if sort == "na":
        return [{"@created_timestamp": "desc"}]

    parts = sort.split("-")
    if len(parts) not in {2, 3}:
        raise HTTPException(status_code=400, detail="Invalid bundle sort: expected field-asc/desc[-type]")

    field, direction = parts[:2]
    field_type = parts[2] if len(parts) == 3 else "string"
    if not field or direction not in {"asc", "desc"} or field_type not in {"string", "number", "date"}:
        raise HTTPException(status_code=400, detail="Invalid bundle sort field, direction, or type")

    if field not in {"@created_timestamp", "reportNo"} and field_type == "string":
        field = f"{field}.keyword"

    value = {"order": direction}

    res = [{field: value}]
    return res


async def delete_bundle(id: str) -> dict:
    delete_res: dict = await delete_doc(_INDEX, id)
    await asyncio.sleep(1)
    return delete_res


async def get_bundles(sort: str, from_: int, size: int, query: str, users_list: list) -> dict:
    query_data: dict = {"terms": {"term": "user.keyword", "arr": users_list}}

    if query:
        query_data: dict = {"filter": {"term": "user.keyword", "arr": users_list}}
        decoded_query = json.loads(base64.b64decode(query).decode("utf-8"))

        for field in decoded_query:
            if field == "name":
                query_data["name.keyword"] = decoded_query["name"]
            else:
                query_data[field] = decoded_query[field]

    sort_list: list = _get_sort_obj(sort)

    return await search_docs(_INDEX, query_data, from_=from_, size=size, sort=sort_list)


async def post_bundle(payload: dict, user_info: dict) -> dict:
    doc: dict = {
        "@created_timestamp": datetime.now().isoformat(),
        "user": user_info.get("username"),
        "bundle": json.dumps(payload["bundle"]),
        "new_version_objects": json.dumps(payload["new_version_objects"]),
        "name": payload["name"],
        "submissionID": payload["submission_id"],
        "internal_status": payload["internal_status"],
        "publicationServer": payload["publication_server"],
        "publicationRoot": payload["publication_root"],
        "publicationStatus": payload["publication_status"],
        "tlp": payload["tlp"],
        "created": payload["created"],
        "modified": payload["modified"],
    }

    most_recent = await search_docs(_INDEX, {}, from_=0, size=1, sort={"@created_timestamp": "desc"}, allow_empty=True)
    hits = most_recent["hits"]["hits"] if most_recent is not None else []
    previous_report_no = hits[0]["_source"]["reportNo"] if hits else 0
    doc["reportNo"] = previous_report_no + 1

    res: dict = await post_doc(_INDEX, doc)
    res["reportNo"] = doc.get("reportNo")
    return res


async def update_bundle(bundle: dict, doc_id: str) -> dict:
    doc: dict = await get_doc(_INDEX, doc_id)

    for field in bundle:
        value = bundle[field]
        if field in _JSON_FIELDS and not isinstance(value, str):
            value = json.dumps(value)
        doc[field] = value

    return await update_doc(_INDEX, doc_id, doc)
