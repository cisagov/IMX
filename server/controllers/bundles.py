import json
from datetime import datetime

from fastapi import HTTPException

from db import post_doc, search_docs

_INDEX = "saved-bundles"


def _get_sort_obj(sort: str) -> dict:
    if sort == "na":
        return {"@created_timestamp": "desc"}

    parts = sort.split("-")
    if len(parts) not in {2, 3}:
        raise HTTPException(status_code=400, detail="Invalid bundle sort: expected field-asc/desc[-type]")

    field, direction = parts[:2]
    field_type = parts[2] if len(parts) == 3 else "string"
    if not field or direction not in {"asc", "desc"} or field_type not in {"string", "number", "date"}:
        raise HTTPException(status_code=400, detail="Invalid bundle sort field, direction, or type")

    # Dates and report numbers are stored directly; text fields use their keyword subfield.
    if field not in {"created", "modified", "@created_timestamp", "reportNo"} and field_type == "string":
        field = f"{field}.keyword"
    return {field: direction}


async def get_bundles(sort: str, from_: int, size: int, users_list: list) -> dict:
    query_data: dict = {"terms": {"term": "user.keyword", "arr": users_list}}
    sort_obj: dict = _get_sort_obj(sort)

    return await search_docs(_INDEX, query_data, from_=from_, size=size, sort=sort_obj)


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

    return await post_doc(_INDEX, doc)
