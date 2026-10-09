import asyncio

from fastapi import HTTPException, Request

from api.taxii import collections
from controllers.roots import get_root_url_from_name


async def fetch_collection_urls(query_list: list) -> list:
    tasks: list = [_get_collection_url_from_root_and_id(**query) for query in query_list]

    return await asyncio.gather(*tasks)


async def _get_collection_url_from_root_and_id(conf: dict, req: Request, root: str, id: str) -> str:
    root_url: str = await get_root_url_from_name(conf, req, root)

    collections_info: dict = await collections(conf, req, root_url)

    for collection in collections_info.get("collections", []):
        if collection["id"] == id:
            return f"{root_url}collections/{id}"
    raise HTTPException(status_code=404, detail="TAXII collection not found")
