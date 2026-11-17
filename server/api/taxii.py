import base64
import time
from typing import Any

import httpx
from fastapi import HTTPException, Request

from api.oidc import get_token
from logger import log_api


async def _get_headers(conf: dict, req: Request | None = None) -> dict[str, str]:
    return {
        "Accept": "application/taxii+json;version=2.1",
        "Content-Type": "application/taxii+json;version=2.1",
        "Authorization": await _get_auth_header(conf, req),
    }


async def _get_auth_header(conf: dict, req: Request | None = None) -> str:
    if conf.get("auth") == "basic":
        username: str = conf["username"]
        password: str = conf["password"]
        auth_str: str = f"{username}:{password}"
        encoded_auth: str = base64.b64encode(auth_str.encode("utf-8")).decode("utf-8")
        return f"Basic {encoded_auth}"
    if req is not None and conf.get("auth") == "oidc" and "imx" in str(conf.get("client")):
        return req.headers.get("Authorization", "")
    if conf.get("auth") == "oidc":
        oidc_conf: dict = {
            "url": conf.get("issuer"),
            "ssl": conf.get("auth_ssl"),
            "client_id": conf.get("client"),
            "client_secret": conf.get("secret"),
        }
        return f"Bearer {await get_token(oidc_conf)}"
    return ""


def _get_verify(conf: dict) -> bool:
    return bool(conf.get("ssl", True))


async def _request(
    method: str,
    url: str,
    conf: dict,
    req: Request | None = None,
    payload: dict[str, Any] | None = None,
    custom_headers: dict | None = None,
) -> dict:
    data, _ = await _request_with_headers(method, url, conf, req, payload, custom_headers)
    return data


async def _request_with_headers(
    method: str,
    url: str,
    conf: dict,
    req: Request | None = None,
    payload: dict[str, Any] | None = None,
    custom_headers: dict | None = None,
) -> tuple[dict, httpx.Headers]:
    """Like _request, but also returns the upstream TAXII response headers."""
    if custom_headers:
        headers = custom_headers
    else:
        headers: dict[str, str] = await _get_headers(conf, req)

    verify: bool = _get_verify(conf)

    start_time: float = time.perf_counter()
    status_code: int = 0
    message: str = ""
    async with httpx.AsyncClient(verify=verify) as client:
        try:
            response: httpx.Response = await client.request(method=method, url=url, headers=headers, json=payload)
            status_code: int = response.status_code
            response.raise_for_status()

            if response.status_code == 204 or not response.content:
                return {}, response.headers
            return response.json(), response.headers
        except httpx.RequestError as exc:
            message: str = str(exc) or "HTTP request error"
            status_code: int = 500
            raise HTTPException(status_code=500, detail=f"An error occurred while requesting: {url}")
        except httpx.HTTPStatusError as exc:
            message: str = str(exc.response.text)
            status_code: int = exc.response.status_code
            if exc.response.status_code == 404:
                raise HTTPException(status_code=404, detail=f"Resource not found at: {url}")
            raise HTTPException(
                status_code=exc.response.status_code,
                detail=f"An error occurred while requesting: {url}",
            )
        finally:
            duration: float = (time.perf_counter() - start_time) * 1000
            log_api(method=method, url=url, status_code=status_code, duration_ms=duration, message=message)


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


async def global_objects(conf: dict, req: Request, root_url: str, query: str, queryBody: dict) -> dict:
    url: str = f"{root_url}ext/v1.0/search{query}"
    headers: dict = {
        "Accept": "*/*",
        "Content-Type": "application/json",
        "Authorization": _get_auth_header(conf, req),
    }

    return await _request("post", url, conf, req, queryBody, headers)


async def objects(
    conf: dict, req: Request, root_url: str, collection_id: str, params: str
) -> tuple[dict, httpx.Headers]:
    url: str = f"{root_url}collections/{collection_id}/objects/{params}"

    return await _request_with_headers("get", url, conf, req)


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
