from typing import Any

import httpx
from fastapi import HTTPException, Request

from api.http import BearerAuth, request
from api.oidc import get_token


async def _get_headers(conf: dict, req: Request | None = None) -> dict[str, str]:
    return {"Accept": "application/taxii+json;version=2.1", "Content-Type": "application/taxii+json;version=2.1"}


async def _get_auth(conf: dict, req: Request | None = None) -> httpx.Auth | None:
    if conf.get("auth") == "basic":
        return httpx.BasicAuth(conf["username"], conf["password"])
    if req is not None and conf.get("auth") == "oidc" and "imx" in str(conf.get("client")):
        token: str = req.headers.get("Authorization", "")
        return BearerAuth(token.removeprefix("Bearer "))
    if conf.get("auth") == "oidc":
        oidc_conf: dict = {
            "url": conf.get("issuer"),
            "ssl": conf.get("auth_ssl"),
            "client_id": conf.get("client"),
            "client_secret": conf.get("secret"),
        }
        return BearerAuth(await get_token(oidc_conf))
    return None


def _get_verify(conf: dict) -> bool:
    return bool(conf.get("ssl", True))


async def _request(
    method: str,
    url: str,
    conf: dict,
    req: Request | None = None,
    payload: dict[str, Any] | None = None,
    custom_headers: dict | None = None,
    include_headers: bool = False,
) -> Any:
    if custom_headers:
        headers = custom_headers
    else:
        headers: dict[str, str] = await _get_headers(conf, req)

    verify: bool = _get_verify(conf)
    auth: httpx.Auth | None = await _get_auth(conf, req)
    return await request(
        method=method, url=url, auth=auth, verify=verify, headers=headers, json=payload, include_headers=include_headers
    )


async def discovery(conf: dict, req: Request | None) -> dict:
    url: str = f"{(conf.get('url'))}/taxii2/"

    return await _request("get", url, conf, req)


async def root_info(conf: dict, req: Request, root_url: str) -> dict:
    return await _request("get", root_url, conf, req)


async def collections(conf: dict, req: Request, root_url: str) -> dict:
    url: str = f"{root_url}collections/"

    return await _request("get", url, conf, req)


async def collection_info(
    conf: dict,
    req: Request,
    root_url: str,
    collection_id: str,
) -> dict:
    url: str = f"{root_url}collections/{collection_id}/"

    return await _request("get", url, conf, req)


async def global_objects(conf: dict, req: Request, root_url: str | None, query: str, queryBody: dict) -> dict:
    if not root_url:
        server_url = conf.get("url")
        if not isinstance(server_url, str) or not server_url.strip():
            raise HTTPException(status_code=500, detail="TAXII server URL is not configured")

        server_url = server_url.rstrip("/")
        api_version = conf.get("api_version")
        api_path = f"/taxii/{api_version}" if api_version else ""
        if api_path and server_url.endswith(api_path):
            server_url = server_url[: -len(api_path)]
        root_url = f"{server_url.rstrip('/')}/"

    url: str = f"{root_url}ext/v1.0/search{query}"
    headers: dict = {
        "Accept": "*/*",
        "Content-Type": "application/json",
    }

    return await _request("post", url, conf, req, queryBody, headers)


async def objects(
    conf: dict, req: Request, root_url: str, collection_id: str, params: str
) -> tuple[dict, httpx.Headers]:
    url: str = f"{root_url}collections/{collection_id}/objects/{params}"

    return await _request("get", url, conf, req, include_headers=True)


async def single_object(conf: dict, req: Request, root_url: str, collection_id: str, object_id: str) -> dict:
    url: str = f"{root_url}collections/{collection_id}/objects/{object_id}/"

    return await _request("get", url, conf, req)


async def object_versions(conf: dict, req: Request, root_url: str, collection_id: str, object_id: str) -> dict:
    url: str = f"{root_url}collections/{collection_id}/objects/{object_id}/versions/"

    return await _request("get", url, conf, req)


async def manifests(conf: dict, req: Request, root_url: str, collection_id: str, params: str) -> dict:
    url: str = f"{root_url}collections/{collection_id}/manifest/{params}"

    return await _request("get", url, conf, req)


async def status(conf: dict, req: Request, root_url: str, status_id: str) -> dict:
    url: str = f"{root_url}status/{status_id}/"

    return await _request("get", url, conf, req)


async def delete_object(
    conf: dict, req: Request, root_url: str, collection_id: str, object_id: str, modified: str | None
) -> dict:
    if modified:
        url: str = f"{root_url}collections/{collection_id}/objects/{object_id}/?match[version]={modified}"
    else:
        url: str = f"{root_url}collections/{collection_id}/objects/{object_id}/"

    return await _request("delete", url, conf, req)


async def publish(bundle: dict[str, Any], conf: dict, req: Request, root_url: str, collection_id: str) -> dict:
    url: str = f"{root_url}collections/{collection_id}/objects/"

    return await _request("post", url, conf, req, bundle)


async def taxii_healthcheck(conf: dict) -> int:
    try:
        await discovery(conf, None)
        return 200
    except:  # noqa: E722
        return 500
