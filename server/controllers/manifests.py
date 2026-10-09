import asyncio
from urllib.parse import urlencode

from fastapi import Request

from api.taxii import manifests
from controllers.collections import fetch_collection_urls
from controllers.subscriptions import get_collections_query_list_from_subs


async def _fetch_manifests(query_list: list) -> list:
    tasks: list = [manifests(**query) for query in query_list]

    return await asyncio.gather(*tasks)


async def manifest_alert_search(user_subs: list, most_recent: list, timestamp: str, req: Request) -> list:
    collections_query_list: list = get_collections_query_list_from_subs(user_subs, most_recent, req)
    collection_urls: list = await fetch_collection_urls(collections_query_list)

    params = "?" + urlencode({"added_after": timestamp, "limit": 64})
    manifest_query_list = [
        {"conf": query["conf"], "req": req, "collection_url": url, "params": params}
        for query, url in zip(collections_query_list, collection_urls, strict=True)
    ]

    return await _fetch_manifests(manifest_query_list)
