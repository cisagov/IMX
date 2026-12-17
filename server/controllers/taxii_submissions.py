import base64
import json
from datetime import datetime

from fastapi import HTTPException, Request

from api.taxii import collection_info
from controllers.config import get_taxii_name_by_url
from controllers.roots import get_name_from_url
from db import aggregate_docs, get_doc, post_doc, search_docs, update_doc

_INDEX: str = "submissions"


def _check_doc_name(doc_name: str):
    if doc_name.endswith("stix.json"):
        return doc_name
    elif doc_name.endswith(".json"):
        doc_name = doc_name.removesuffix(".json")

    return f"{doc_name}.stix.json"


def _get_offset(page: int) -> int:
    match page:
        case 0 | 1:
            return 0
        case _:
            return (page - 1) * 10


async def get_stats(user: str) -> dict:
    aggregate_res: dict = await aggregate_docs(_INDEX, user)

    status_resp: dict = aggregate_res["status_resp"]
    date_resp: dict = aggregate_res["date_resp"]
    data_to_send_back: dict = {
        "total": status_resp["hits"]["total"]["value"],
        "day": [],
        "status": {"complete": 0, "pending": 0, "unknown": 0},
    }

    for entry in date_resp["aggregations"]["by_day"]["buckets"]:
        date: str = entry["key_as_string"]
        count: int = entry["doc_count"]
        if count > 0:
            data_to_send_back["day"].append({"date": date, "count": count})

    for status in status_resp["aggregations"]["by_status"]["buckets"]:
        data_to_send_back["status"][status["key"]] = status["doc_count"]

    data_to_send_back["status"]["unknown"] = (
        data_to_send_back["total"] - data_to_send_back["status"]["complete"] - data_to_send_back["status"]["pending"]
    )
    return data_to_send_back


async def get_submission_by_doc_id(doc_id: str) -> dict:
    return await get_doc(_INDEX, doc_id)


async def _get_submission_by_status_id(status_id: str) -> dict:
    query_data: dict = {"wildcard": {"url.keyword": f"*{status_id}*"}}
    query_res: dict = await search_docs(_INDEX, query_data, from_=0, size=1, sort={})
    hits_arr: list = query_res["hits"]["hits"]
    return hits_arr[0] if hits_arr else {}


async def get_submission_by_status_id(status_id: str) -> dict:
    doc: dict = await _get_submission_by_status_id(status_id)
    if not doc:
        raise HTTPException(status_code=404, detail="Submission not found")

    source: dict = doc["_source"]
    if isinstance(source.get("res"), str):
        source["res"] = json.loads(source["res"])

    return source


async def get_taxii_submissions(users_list: list, page: int) -> dict:
    query_data: dict = {"terms": {"term": "user.keyword", "arr": users_list}}
    from_: int = _get_offset(page)
    size: int = 10
    sort: dict = {"@created_timestamp": "desc"}

    search_res: dict | None = await search_docs(_INDEX, query_data, from_=from_, size=size, sort=sort, allow_empty=True)

    if search_res is None:
        return {"total": {"value": 0, "relation": "eq"}, "max_score": None, "hits": []}

    for hit in search_res["hits"]["hits"]:
        source = hit["_source"]
        if isinstance(source.get("res"), str):
            source["res"] = json.loads(source["res"])
        # Collection IDs are stored as plain strings.

    return search_res["hits"]


async def search_taxii_submissions(user: str, query: str) -> dict:
    try:
        decoded = json.loads(base64.b64decode(query))
    except ValueError as exc:
        raise HTTPException(status_code=400, detail="Invalid search query") from exc

    if not isinstance(decoded, dict):
        raise HTTPException(status_code=400, detail="Invalid search query")

    # User last so the query cannot override it
    decoded.pop("user.keyword", None)
    query_data: dict = {**decoded, "user.keyword": user}

    search_res: dict = await search_docs(_INDEX, query_data, from_=0, size=10, sort={})

    for hit in search_res["hits"]["hits"]:
        source = hit["_source"]
        if isinstance(source.get("res"), str):
            source["res"] = json.loads(source["res"])

    return search_res["hits"]


async def post_taxii_submission(
    submission: dict, user_info: dict, taxii_conf: dict, root_url: str, col_id: str, doc_name: str, req: Request
) -> None:
    temp_url: str = str(taxii_conf.get("url"))
    collection = await collection_info(taxii_conf, req, root_url, col_id)
    document: dict = {
        "@created_timestamp": datetime.now().isoformat(),
        "res": json.dumps(submission),
        "taxiiServer": taxii_conf.get("url"),
        "taxiiName": get_taxii_name_by_url(temp_url),
        "root": get_name_from_url(root_url),
        "collection": collection,
        "collectionTitle": collection.get("title", col_id),
        "url": f"{root_url}status/{submission.get('id')}/",
        "user": user_info.get("username"),
        "docName": _check_doc_name(doc_name),
        "status": submission.get("status"),
    }

    await post_doc(_INDEX, document)


async def update_taxii_submission(submission: dict, status_id: str) -> None:
    doc = await _get_submission_by_status_id(status_id)
    if not doc:
        return

    source = doc["_source"]
    source["res"] = json.dumps(submission)
    source["status"] = submission.get("status")
    await update_doc(_INDEX, doc["_id"], source)
