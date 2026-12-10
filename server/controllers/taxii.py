import asyncio
from collections.abc import Awaitable, Callable

from fastapi import BackgroundTasks, HTTPException, Request

from api.admin import permissions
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
from controllers.roots import get_name_from_url
from controllers.taxii_submissions import post_taxii_submission, update_taxii_submission
from controllers.user import format_user_profile
from startup.auth import get_current_user

# How a TAXII server answers a caller who may not use an API root: not signed in for it, refused, or hidden from them.
_NO_ACCESS: frozenset[int] = frozenset({401, 403, 404})


async def _fetch_if_allowed(
    fetch: Callable[..., Awaitable[dict]], conf: dict, req: Request, root_url: str
) -> dict | None:
    """One API root's data, or None when the TAXII server refuses the caller that root."""
    try:
        return await fetch(conf=conf, req=req, root_url=root_url)
    except HTTPException as exc:
        if exc.status_code in _NO_ACCESS:
            return None
        raise


async def _fetch_root_data(
    root_urls: list[str], conf: dict, req: Request, fetch: Callable[..., Awaitable[dict]]
) -> list[dict | None]:
    """Preserve root order for both sequential and concurrent TAXII queries."""
    if conf.get("bulk_query") == "false":
        return [await _fetch_if_allowed(fetch, conf, req, url) for url in root_urls]
    return await asyncio.gather(*(_fetch_if_allowed(fetch, conf, req, url) for url in root_urls))


async def _get_imx_permissions(conf: dict, req: Request) -> dict[str, dict[str, dict]] | None:
    """Determine whether the connected server is an IMX TAXII Server.
    If it is, returns what the caller may read and write, as {API root name: {collection id: permissions}}.

    None for any other TAXII server.
    """
    if "admin_version" not in conf:
        return None

    return {
        root["api-root"]: {collection["id"]: collection for collection in root.get("collections", [])}
        for root in await permissions(conf, req)
    }


def _allowed_collections(found: list[dict], granted: dict[str, dict] | None) -> list[dict]:
    """The collections of one API root that the caller may read or write, each saying which.

    On an IMX TAXII server the flags a collection carries are its own settings, so the caller's permissions replace
    them and a collection without any is left out. Any other server reports the caller's own access in those flags,
    as TAXII 2.1 requires.
    """
    if granted is not None:
        found = [
            {
                **collection,
                "can_read": granted[collection["id"]].get("can_read") is True,
                "can_write": granted[collection["id"]].get("can_write") is True,
            }
            for collection in found
            if collection.get("id") in granted
        ]

    return [
        collection for collection in found if collection.get("can_read") is True or collection.get("can_write") is True
    ]


async def init_connect(conf: dict, req: Request) -> dict:
    """Describes a TAXII server"""
    result: dict = await discovery(conf, req)
    result["required"] = conf["required"]
    result["roots"] = {}
    result["url"] = conf.get("url")

    imx_permissions = await _get_imx_permissions(conf, req)
    api_roots: list = result.get("api_roots", [])
    if imx_permissions is not None:
        api_roots = [root for root in api_roots if get_name_from_url(root) in imx_permissions]

    info_res = await _fetch_root_data(api_roots, conf, req, root_info)
    collections_res = await _fetch_root_data(api_roots, conf, req, collections)
    for root, info, collections_data in zip(api_roots, info_res, collections_res, strict=True):
        if info is None or collections_data is None:
            continue

        granted = None if imx_permissions is None else imx_permissions[get_name_from_url(root)]
        allowed = _allowed_collections(collections_data.get("collections", []), granted)
        if not allowed:
            continue

        data: dict = info.copy()
        data["url"] = root
        data["collections"] = {collection.get("title", "Untitled"): collection for collection in allowed}
        result["roots"][data.get("title", "Unknown")] = data

    result["api_roots"] = [data["url"] for data in result["roots"].values()]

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
