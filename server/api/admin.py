"""Calls to a TAXII server's admin API.

Each function makes one request to the TAXII server described by `conf`, an entry of `taxii_servers` in the
configuration file, and signs in the way that entry says (see `api.taxii`). The admin API sits beside the TAXII API, not
under it, which is why the `/taxii/v2.1-os` suffix is dropped from the configured address.
"""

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
    """Send one request to a TAXII server's admin API and return its JSON body, or None when the body is empty.

    A TAXII error is raised as an HTTPException with the same status, and a request that got no answer as a 500. Every
    request is logged, whatever its outcome.
    """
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
    """The admin API version configured for a TAXII server, such as v1.0. Raises a 404 when none is configured."""
    if "admin_version" not in conf:
        raise HTTPException(status_code=404, detail="Admin version not found.")
    return conf["admin_version"]


async def users(conf: dict, req: Request) -> list:
    """List every user on the TAXII server."""
    admin_version: str = _get_admin_version(conf)

    url: str = f"{conf['url'].replace('/taxii/v2.1-os', '')}/admin/{admin_version}/users"

    return await _request("get", url, conf, req)


async def permissions(conf: dict, req: Request) -> dict:
    """The read and write permissions the caller's own credentials give them."""
    admin_version: str = _get_admin_version(conf)

    url: str = f"{conf['url']}/admin/{admin_version}/permissions"

    return await _request("get", url, conf, req)


async def api_roots(conf: dict, req: Request) -> list:
    """List every API root, with the roles that may read and write each of its collections."""
    admin_version: str = _get_admin_version(conf)
    url: str = f"{conf['url'].replace('/taxii/v2.1-os', '')}/admin/{admin_version}/api-roots"

    return await _request("get", url, conf, req)


async def collections(conf: dict, req: Request) -> list:
    """List every collection, whether or not it is assigned to an API root."""
    admin_version: str = _get_admin_version(conf)
    url: str = f"{conf['url'].replace('/taxii/v2.1-os', '')}/admin/{admin_version}/collections"

    return await _request("get", url, conf, req)


async def cui(conf: dict, req: Request, fragment: str, collection: str, token: str) -> dict:
    """One page, of up to 64, of the marking definitions in a collection.

    `token` is appended to the query as is: it is empty for the first page and `&next=...` for a later one.
    """
    url: str = (
        f"{conf['url']}/{fragment}/collections/{collection}/objects/?match[type]=marking-definition&limit=64{token}"
    )

    return await _request("get", url, conf, req)


async def fragments(conf: dict, req: Request, fragment: str) -> dict:
    """The collections assigned to an API root."""
    admin_version: str = _get_admin_version(conf)
    url: str = f"{conf['url'].replace('/taxii/v2.1-os', '')}/admin/{admin_version}/api-root/{fragment}/collections"

    return await _request("get", url, conf, req)


async def groups(conf: dict, req: Request) -> list:
    """List every marking group."""
    admin_version: str = _get_admin_version(conf)
    url: str = f"{conf['url'].replace('/taxii/v2.1-os', '')}/admin/{admin_version}/groups"

    return await _request("get", url, conf, req)


async def lenients(conf: dict, req: Request, fragment: str, collection: str | None = None) -> dict:
    """The validation checks relaxed on ingest for an API root, or for one of its collections when one is given."""
    admin_version: str = _get_admin_version(conf)
    root_url: str = f"{conf['url'].replace('/taxii/v2.1-os', '')}/admin/{admin_version}/api-root/{fragment}"

    if collection:
        url: str = f"{root_url}/{collection}/lenients"
    else:
        url: str = f"{root_url}/lenients"

    return await _request("get", url, conf, req)


async def role(conf: dict, req: Request, role: str) -> dict:
    """Where a role is used: its API root and collection permissions, and the users who have it."""
    admin_version: str = _get_admin_version(conf)
    url: str = f"{conf['url'].replace('/taxii/v2.1-os', '')}/admin/{admin_version}/role/{role}"

    return await _request("get", url, conf, req)


async def roles(conf: dict, req: Request) -> list:
    """List the roles in use. A role exists on the TAXII server only while something refers to it."""
    admin_version: str = _get_admin_version(conf)
    url: str = f"{conf['url'].replace('/taxii/v2.1-os', '')}/admin/{admin_version}/roles"

    return await _request("get", url, conf, req)


async def create_collection(conf: dict, req: Request, payload: dict, create: bool) -> dict:
    """Create or replace a collection. `create` asks the TAXII server to make sure a new one is created."""
    admin_version: str = _get_admin_version(conf)
    if create:
        url: str = f"{conf['url'].replace('/taxii/v2.1-os', '')}/admin/{admin_version}/collection?create=true"
    else:
        url: str = f"{conf['url'].replace('/taxii/v2.1-os', '')}/admin/{admin_version}/collection"

    return await _request("post", url, conf, req, payload)


async def update_collection(conf: dict, req: Request, payload: Any, type: str, collection: str) -> dict:
    """Change one part of a collection.

    `type` is the TAXII action, such as setTitle, setAlias or addMedia_type, and `payload` is its new value.
    """
    admin_version: str = _get_admin_version(conf)

    url: str = f"{conf['url'].replace('/taxii/v2.1-os', '')}/admin/{admin_version}/collection/{collection}/{type}"

    return await _request("post", url, conf, req, payload)


async def create_lenient(conf: dict, req: Request, fragment: str, collection: str, validations: list) -> dict:
    """Set the validation checks relaxed on ingest for an API root, or for one of its collections when one is given."""
    admin_version: str = _get_admin_version(conf)
    root_url: str = f"{conf['url'].replace('/taxii/v2.1-os', '')}/admin/{admin_version}/api-root/{fragment}"
    if collection:
        url: str = f"{root_url}/{collection}/lenients"
    else:
        url: str = f"{root_url}/lenients"

    return await _request("post", url, conf, req, validations)


async def create_api_root(conf: dict, req: Request, payload: dict, create: bool) -> dict:
    """Create or replace an API root. `create` asks the TAXII server to make sure a new one is created."""
    admin_version: str = _get_admin_version(conf)
    if create:
        url: str = f"{conf['url'].replace('/taxii/v2.1-os', '')}/admin/{admin_version}/api-root?create=true"
    else:
        url: str = f"{conf['url'].replace('/taxii/v2.1-os', '')}/admin/{admin_version}/api-root"

    return await _request("post", url, conf, req, payload)


async def create_api_root_alias(conf: dict, req: Request, fragment: str, payload: dict) -> dict:
    """Set an API root's alias."""
    admin_version: str = _get_admin_version(conf)
    url: str = f"{conf['url'].replace('/taxii/v2.1-os', '')}/admin/{admin_version}/api-root/{fragment}/add"

    return await _request("post", url, conf, req, payload)


async def create_group(conf: dict, req: Request, payload: dict) -> dict:
    """Create or update a marking group."""
    admin_version: str = _get_admin_version(conf)
    url: str = f"{conf['url'].replace('/taxii/v2.1-os', '')}/admin/{admin_version}/group"

    return await _request("post", url, conf, req, payload)


async def create_pkcs12_user(conf: dict, req: Request, payload: dict) -> dict:
    """Install an uploaded certificate as a user."""
    admin_version: str = _get_admin_version(conf)
    url: str = f"{conf['url'].replace('/taxii/v2.1-os', '')}/admin/{admin_version}/pkcs12/byo"

    return await _request("post", url, conf, req, payload)


async def create_user(conf: dict, req: Request, payload: dict, create: bool) -> dict:
    """Create or replace a user. `create` asks the TAXII server to make sure a new one is created."""
    admin_version: str = _get_admin_version(conf)
    if create:
        url: str = f"{conf['url'].replace('/taxii/v2.1-os', '')}/admin/{admin_version}/user?create=true"
    else:
        url: str = f"{conf['url'].replace('/taxii/v2.1-os', '')}/admin/{admin_version}/user"

    return await _request("post", url, conf, req, payload)


async def update_api_root_rw(conf: dict, req: Request, fragment: str, payload: dict) -> dict:
    """Give roles read and write access to a collection within an API root.

    This is also what assigns the collection to the API root.
    """
    admin_version: str = _get_admin_version(conf)
    url: str = f"{conf['url'].replace('/taxii/v2.1-os', '')}/admin/{admin_version}/api-root/{fragment}/addRW"

    return await _request("post", url, conf, req, payload)


async def delete_api_root(conf: dict, req: Request, fragment: str) -> dict:
    """Delete an API root."""
    admin_version: str = _get_admin_version(conf)
    url: str = f"{conf['url'].replace('/taxii/v2.1-os', '')}/admin/{admin_version}/api-root/{fragment}"

    return await _request("delete", url, conf, req)


async def delete_collection(conf: dict, req: Request, id: str) -> dict:
    """Delete a collection, by id or alias."""
    admin_version: str = _get_admin_version(conf)
    url: str = f"{conf['url'].replace('/taxii/v2.1-os', '')}/admin/{admin_version}/collection/{id}"

    return await _request("delete", url, conf, req)


async def delete_group(conf: dict, req: Request, group: str) -> dict | None:
    """Delete a marking group. The TAXII server answers a successful delete with an empty body."""
    admin_version: str = _get_admin_version(conf)
    url: str = f"{conf['url'].replace('/taxii/v2.1-os', '')}/admin/{admin_version}/group/{group}"

    return await _request("delete", url, conf, req)


async def delete_user(conf: dict, req: Request, user: str) -> dict:
    """Delete a user by name."""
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
    """Base address of the TAXII sync job API."""
    admin_version: str = _get_admin_version(conf)
    return f"{conf['url'].replace('/taxii/v2.1-os', '')}/admin/{admin_version}/clientJob"


async def client_jobs(conf: dict, req: Request) -> list:
    """List the TAXII sync jobs."""
    url: str = f"{_client_job_url(conf)}/list"

    return await _request("get", url, conf, req, custom_headers=_JSON_HEADERS)


async def create_client_job(conf: dict, req: Request, payload: dict) -> Any:
    """Create a TAXII sync job from its configuration."""
    url: str = f"{_client_job_url(conf)}/taxii"

    return await _request("post", url, conf, req, payload, _JSON_HEADERS)


async def create_client_job_snapshot(conf: dict, req: Request, job: str, payload: dict) -> Any:
    """Give a TAXII sync job, named by its uuid, its snapshot: the time window it works through."""
    url: str = f"{_client_job_url(conf)}/{job}/snapshot"

    return await _request("post", url, conf, req, payload, _JSON_HEADERS)


async def delete_client_job(conf: dict, req: Request, job: str) -> Any:
    """Delete a TAXII sync job by its uuid."""
    url: str = f"{_client_job_url(conf)}/{job}"

    return await _request("delete", url, conf, req, custom_headers=_JSON_HEADERS)
