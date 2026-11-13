import time
from typing import Any

import httpx
from fastapi import HTTPException, Request

from api.taxii import _get_headers, _get_verify
from logger import log_api


async def _request(
    method: str,
    url: str,
    conf: dict,
    req: Request,
    payload: dict[str, Any] | list | None = None,
    custom_headers: dict | None = None,
) -> Any:
    headers: dict = {**_get_headers(conf, req), **(custom_headers or {})}
    verify: bool = _get_verify(conf)

    start_time: float = time.perf_counter()
    status_code: int = 0
    message: str = ""
    async with httpx.AsyncClient(verify=verify) as client:
        try:
            response: httpx.Response = await client.request(method=method, url=url, headers=headers, json=payload)
            status_code: int = response.status_code
            response.raise_for_status()

            return response.json() if response.content else None
        except httpx.RequestError as exc:
            message: str = str(exc)
            status_code: int = 500
            raise HTTPException(status_code=500, detail=f"An error occurred while requesting: {url}")
        except httpx.HTTPStatusError as exc:
            message: str = str(exc)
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


def _get_admin_version(conf: dict) -> str:
    if "admin_version" not in conf:
        raise HTTPException(status_code=404, detail="Admin version not found.")
    return conf["admin_version"]


async def users(conf: dict, req: Request) -> list:
    admin_version: str = _get_admin_version(conf)

    url: str = f"{conf['url'].replace('/taxii/v2.1-os', '')}/admin/{admin_version}/users"

    return await _request("get", url, conf, req)


async def permissions(conf: dict, req: Request) -> dict:
    admin_version: str = _get_admin_version(conf)

    url: str = f"{conf['url']}/admin/{admin_version}/permissions"

    return await _request("get", url, conf, req)


async def api_roots(conf: dict, req: Request) -> list:
    admin_version: str = _get_admin_version(conf)
    url: str = f"{conf['url'].replace('/taxii/v2.1-os', '')}/admin/{admin_version}/api-roots"

    return await _request("get", url, conf, req)


async def collections(conf: dict, req: Request) -> list:
    admin_version: str = _get_admin_version(conf)
    url: str = f"{conf['url'].replace('/taxii/v2.1-os', '')}/admin/{admin_version}/collections"

    return await _request("get", url, conf, req)


async def cui(conf: dict, req: Request, fragment: str, collection: str, token: str) -> dict:
    url: str = (
        f"{conf['url']}/{fragment}/collections/{collection}/objects/?match[type]=marking-definition&limit=64{token}"
    )

    return await _request("get", url, conf, req)


async def fragments(conf: dict, req: Request, fragment: str) -> dict:
    admin_version: str = _get_admin_version(conf)
    url: str = f"{conf['url'].replace('/taxii/v2.1-os', '')}/admin/{admin_version}/api-root/{fragment}/collections"

    return await _request("get", url, conf, req)


async def groups(conf: dict, req: Request) -> list:
    admin_version: str = _get_admin_version(conf)
    url: str = f"{conf['url'].replace('/taxii/v2.1-os', '')}/admin/{admin_version}/groups"

    return await _request("get", url, conf, req)


async def lenients(conf: dict, req: Request, fragment: str, collection: str | None = None) -> dict:
    admin_version: str = _get_admin_version(conf)
    root_url: str = f"{conf['url'].replace('/taxii/v2.1-os', '')}/admin/{admin_version}/api-root/{fragment}"

    if collection:
        url: str = f"{root_url}/{collection}/lenients"
    else:
        url: str = f"{root_url}/lenients"

    return await _request("get", url, conf, req)


async def role(conf: dict, req: Request, role: str) -> dict:
    admin_version: str = _get_admin_version(conf)
    url: str = f"{conf['url'].replace('/taxii/v2.1-os', '')}/admin/{admin_version}/role/{role}"

    return await _request("get", url, conf, req)


async def roles(conf: dict, req: Request) -> list:
    admin_version: str = _get_admin_version(conf)
    url: str = f"{conf['url'].replace('/taxii/v2.1-os', '')}/admin/{admin_version}/roles"

    return await _request("get", url, conf, req)


async def create_collection(conf: dict, req: Request, payload: dict, create: bool) -> dict:
    admin_version: str = _get_admin_version(conf)
    if create:
        url: str = f"{conf['url'].replace('/taxii/v2.1-os', '')}/admin/{admin_version}/collection?create=true"
    else:
        url: str = f"{conf['url'].replace('/taxii/v2.1-os', '')}/admin/{admin_version}/collection"

    return await _request("post", url, conf, req, payload)


async def update_collection(conf: dict, req: Request, payload: Any, type: str, collection: str) -> dict:
    admin_version: str = _get_admin_version(conf)

    url: str = f"{conf['url'].replace('/taxii/v2.1-os', '')}/admin/{admin_version}/collection/{collection}/{type}"

    return await _request("post", url, conf, req, payload)


async def create_lenient(conf: dict, req: Request, fragment: str, collection: str, validations: list) -> dict:
    admin_version: str = _get_admin_version(conf)
    root_url: str = f"{conf['url'].replace('/taxii/v2.1-os', '')}/admin/{admin_version}/api-root/{fragment}"
    if collection:
        url: str = f"{root_url}/{collection}/lenients"
    else:
        url: str = f"{root_url}/lenients"

    return await _request("post", url, conf, req, validations)


async def create_api_root(conf: dict, req: Request, payload: dict, create: bool) -> dict:
    admin_version: str = _get_admin_version(conf)
    if create:
        url: str = f"{conf['url'].replace('/taxii/v2.1-os', '')}/admin/{admin_version}/api-root?create=true"
    else:
        url: str = f"{conf['url'].replace('/taxii/v2.1-os', '')}/admin/{admin_version}/api-root"

    return await _request("post", url, conf, req, payload)


async def create_api_root_alias(conf: dict, req: Request, fragment: str, payload: dict) -> dict:
    admin_version: str = _get_admin_version(conf)
    url: str = f"{conf['url'].replace('/taxii/v2.1-os', '')}/admin/{admin_version}/api-root/{fragment}/add"

    return await _request("post", url, conf, req, payload)


async def create_group(conf: dict, req: Request, payload: dict) -> dict:
    admin_version: str = _get_admin_version(conf)
    url: str = f"{conf['url'].replace('/taxii/v2.1-os', '')}/admin/{admin_version}/group"

    return await _request("post", url, conf, req, payload)


async def create_pkcs12_user(conf: dict, req: Request, payload: dict) -> dict:
    admin_version: str = _get_admin_version(conf)
    url: str = f"{conf['url'].replace('/taxii/v2.1-os', '')}/admin/{admin_version}/pkcs12/byo"

    return await _request("post", url, conf, req, payload)


async def create_user(conf: dict, req: Request, payload: dict, create: bool) -> dict:
    admin_version: str = _get_admin_version(conf)
    if create:
        url: str = f"{conf['url'].replace('/taxii/v2.1-os', '')}/admin/{admin_version}/user?create=true"
    else:
        url: str = f"{conf['url'].replace('/taxii/v2.1-os', '')}/admin/{admin_version}/user"

    return await _request("post", url, conf, req, payload)


async def update_api_root_rw(conf: dict, req: Request, fragment: str, payload: dict) -> dict:
    admin_version: str = _get_admin_version(conf)
    url: str = f"{conf['url'].replace('/taxii/v2.1-os', '')}/admin/{admin_version}/api-root/{fragment}/addRW"

    return await _request("post", url, conf, req, payload)


async def delete_api_root(conf: dict, req: Request, fragment: str) -> dict:
    admin_version: str = _get_admin_version(conf)
    url: str = f"{conf['url'].replace('/taxii/v2.1-os', '')}/admin/{admin_version}/api-root/{fragment}"

    return await _request("delete", url, conf, req)


async def delete_collection(conf: dict, req: Request, id: str) -> dict:
    admin_version: str = _get_admin_version(conf)
    url: str = f"{conf['url'].replace('/taxii/v2.1-os', '')}/admin/{admin_version}/collection/{id}"

    return await _request("delete", url, conf, req)


async def delete_group(conf: dict, req: Request, group: str) -> dict | None:
    """Delete a marking group. The TAXII server answers a successful delete with an empty body."""
    admin_version: str = _get_admin_version(conf)
    url: str = f"{conf['url'].replace('/taxii/v2.1-os', '')}/admin/{admin_version}/group/{group}"

    return await _request("delete", url, conf, req)


async def delete_user(conf: dict, req: Request, user: str) -> dict:
    admin_version: str = _get_admin_version(conf)
    url: str = f"{conf['url'].replace('/taxii/v2.1-os', '')}/admin/{admin_version}/user/{user}"

    return await _request("delete", url, conf, req)


async def delete_role(conf: dict, req: Request, role: str) -> dict | None:
    """Delete a role. The TAXII server answers a successful delete with an empty body."""
    admin_version: str = _get_admin_version(conf)
    url: str = f"{conf['url'].replace('/taxii/v2.1-os', '')}/admin/{admin_version}/role/{role}"

    return await _request("delete", url, conf, req)


_JSON_HEADERS: dict = {"Accept": "application/json", "Content-Type": "application/json"}


def _client_job_url(conf: dict) -> str:
    admin_version: str = _get_admin_version(conf)
    return f"{conf['url'].replace('/taxii/v2.1-os', '')}/admin/{admin_version}/clientJob"


async def client_jobs(conf: dict, req: Request) -> list:
    url: str = f"{_client_job_url(conf)}/list"

    return await _request("get", url, conf, req, custom_headers=_JSON_HEADERS)


async def create_client_job(conf: dict, req: Request, payload: dict) -> Any:
    url: str = f"{_client_job_url(conf)}/taxii"

    return await _request("post", url, conf, req, payload, _JSON_HEADERS)


async def create_client_job_snapshot(conf: dict, req: Request, job: str, payload: dict) -> Any:
    url: str = f"{_client_job_url(conf)}/{job}/snapshot"

    return await _request("post", url, conf, req, payload, _JSON_HEADERS)


async def delete_client_job(conf: dict, req: Request, job: str) -> Any:
    url: str = f"{_client_job_url(conf)}/{job}"

    return await _request("delete", url, conf, req, custom_headers=_JSON_HEADERS)
