import asyncio
from datetime import UTC, datetime

from fastapi import Request

from controllers.manifests import manifest_alert_search
from controllers.subscriptions import get_user_subs
from controllers.user import get_most_recent_manifest_query, update_most_recent_manifest_query
from db import get_doc, post_doc, search_docs, update_doc


async def get_alerts(index: str, query_data: dict, size: int, from_: int) -> dict:
    sort_dict: dict = {"@created_timestamp": "desc"}
    result: dict = await search_docs(index, query_data, from_=from_, size=size, sort=sort_dict)
    return result["hits"]


async def get_unread_alerts(index: str, user: dict, req: Request) -> dict:
    user_subs: list = await get_user_subs(user)
    most_recent: dict = await get_most_recent_manifest_query(user)

    most_recent_hits: list = most_recent["hits"]["hits"]
    timestamp = datetime.fromisoformat(most_recent_hits[0]["_source"]["last_updated"])
    now = datetime.now(UTC)

    manifest_res: list = await manifest_alert_search(user_subs, most_recent_hits, timestamp.isoformat(), req)
    await update_most_recent_manifest_query(now.isoformat(), most_recent, user_subs, user)

    await _create_alerts(manifest_res, user)

    query_data: dict = {"feature.keyword": "alert", "read": False}
    size: int = 15
    from_: int = 0
    sort_obj: dict = {"@created_timestamp": "desc"}

    return await search_docs(index, query_data, from_=from_, size=size, sort=sort_obj)


async def mark_as_read(index: str, doc_id: str) -> dict:
    get_res: dict = await get_doc(index, doc_id)
    get_res["read"] = True

    update_res: dict = await update_doc(index, doc_id, get_res)
    return {"data": update_res}


async def _post_alerts(alert_list: list) -> list:
    tasks = [post_doc(**alert) for alert in alert_list]

    return await asyncio.gather(*tasks)


async def _create_alerts(manifest_res: list, user: dict) -> list:
    index: str = f"user-data-{user.get('username')}"
    alert_list: list = []

    for res in manifest_res:
        temp_alert: dict = res
        temp_alert["feature"] = "alert"
        temp_alert["read"] = False

        alert_list.append({"index": index, "doc": temp_alert})

    return await _post_alerts(alert_list)
