import asyncio
from collections.abc import Awaitable, Callable

from fastapi import BackgroundTasks, Request

from api.taxii import (
    collection_info,
    collections,
    delete_object,
    discovery,
    global_objects,
    manifests,
    objects,
    publish,
    root_info,
    status,
)
from controllers.taxii_submissions import post_taxii_submission, update_taxii_submission
from controllers.user import format_user_profile
from startup.auth import get_current_user


async def _fetch_root_data(
    root_urls: list[str], conf: dict, req: Request, fetch: Callable[..., Awaitable[dict]]
) -> list[dict]:
    """Preserve root order for both sequential and concurrent TAXII queries."""
    if conf.get("bulk_query") == "false":
        return [await fetch(conf=conf, req=req, root_url=url, raise_status=False) for url in root_urls]
    return await asyncio.gather(*(fetch(conf=conf, req=req, root_url=url, raise_status=False) for url in root_urls))


async def init_connect(conf: dict, req: Request) -> dict:
    result: dict = await discovery(conf, req)
    result["required"] = conf["required"]
    result["roots"] = {}
    result["url"] = conf.get("url")

    api_roots: list = result.get("api_roots", [])
    info_res = await _fetch_root_data(api_roots, conf, req, root_info)
    collections_res = await _fetch_root_data(api_roots, conf, req, collections)
    for i, root in enumerate(api_roots):
        data: dict = info_res[i].copy()
        data["url"] = root
        current_collections_data = collections_res[i].get("collections", [])
        data["collections"] = {
            collection.get("title", "Untitled"): collection for collection in current_collections_data
        }
        result["roots"][data.get("title", "Unknown")] = data

    return result


async def get_discovery(conf: dict, req: Request) -> dict:
    return await discovery(conf, req)


async def get_status(
    conf: dict, req: Request, poll: bool, root_url: str, status_id: str, background_tasks: BackgroundTasks
) -> dict:
    status_res: dict = await status(conf, req, root_url, status_id)

    if poll and status_res.get("status") == "complete":
        background_tasks.add_task(update_taxii_submission, status_res, status_id)

    return status_res


async def post_objects(bundle: dict, root_url: str, col_id: str, conf: dict, req: Request, doc_name: str) -> dict:
    publish_res: dict = await publish(bundle, conf, req, root_url, col_id)
    user_info: dict = format_user_profile(get_current_user(req))

    if publish_res.get("status") in {"pending", "complete"}:
        await post_taxii_submission(publish_res, user_info, conf, root_url, col_id, doc_name, req)

    return publish_res


DATE_ADDED_LAST_HEADER: str = "X-TAXII-Date-Added-Last"


async def get_stix(root_url: str, col_id: str, query: str, conf: dict, req: Request) -> tuple[dict, str | None]:
    """Returns the TAXII envelope and the X-TAXII-Date-Added-Last header (used for paging, e.g. AIS)."""
    stix_res, headers = await objects(conf, req, root_url, col_id, query)

    return stix_res, headers.get(DATE_ADDED_LAST_HEADER)


async def get_stix_global(root_url: str | None, query: str, body: dict, conf: dict, req: Request) -> dict:
    stix_res: dict = await global_objects(conf, req, root_url, query, body)

    return stix_res


async def get_stix_manifests(root_url: str, col_id: str, query: str, conf: dict, req: Request) -> dict:
    manifest_res: dict = await manifests(conf, req, root_url, col_id, query)

    return manifest_res


async def remove_stix(root_url: str, col_id: str, id: str, modified: str | None, conf: dict, req: Request) -> dict:
    delete_res: dict = await delete_object(conf, req, root_url, col_id, id, modified)
    return delete_res


async def get_collection(conf: dict, req: Request, root_url: str, collection_id: str) -> dict:
    collection_res: dict = await collection_info(conf, req, root_url, collection_id)
    print(collection_res)
    return collection_res
