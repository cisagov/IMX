from fastapi import Request

from controllers.config import get_taxii_conf
from db import search_all_docs_array

_INDEX: str = "subscriptions"


async def get_user_subs(user: dict) -> list:
    query_data: dict = {"users": user.get("username")}
    size: int = 50
    from_: int = 0
    sort_obj: dict = {"@created_timestamp": "desc"}

    return await search_all_docs_array(_INDEX, query_data, size, from_, sort_obj)


def get_collections_query_list_from_subs(user_subs: list, most_recent: list, req: Request) -> list:
    previous_subs = most_recent[0]["_source"]["subs"] if most_recent else []
    previous_ids = {sub["_id"] for sub in previous_subs}
    query_list: list = []

    for sub in user_subs:
        if sub["_id"] not in previous_ids:
            continue

        source: dict = sub["_source"]
        taxii_conf: dict = get_taxii_conf(req.app.state.settings, source["taxiiServer"])
        collection_query_conf: dict = {
            "conf": taxii_conf,
            "req": req,
            "root": source["sub"]["apiRootPath"],
            "id": source["sub"]["collection"],
        }

        query_list.append(collection_query_conf)

    return query_list
