import asyncio
import time
from typing import Any
from urllib.parse import quote

import httpx
from fastapi import HTTPException, Request

from logger import log_api
from startup.env import Settings


async def _request(method: str, url: str, headers: dict, verify: bool, payload: dict | None = None) -> Any:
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
            message: str = str(exc) or "HTTP request error"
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


def _admin_url(settings: Settings) -> str:
    issuer_parts = settings.oidc_issuer.split("/")
    base_url = f"{issuer_parts[0]}//{issuer_parts[2]}"
    return f"{base_url}/admin/realms/{issuer_parts[-1]}"


async def get_keycloak_users(req: Request, group_list: list, settings: Settings) -> list:
    if not group_list:
        return []

    headers = {"Authorization": req.headers.get("Authorization")}
    ssl_verify: bool = settings.oidc_ssl
    admin_url: str = _admin_url(settings)

    if "all" in group_list:
        return await _request("get", f"{admin_url}/users", headers, ssl_verify)

    results = await asyncio.gather(
        *[_request("get", f"{admin_url}/roles/{group}/users", headers, ssl_verify) for group in group_list]
    )
    return [user for group_users in results for user in group_users]


async def get_keycloak_roles(req: Request, settings: Settings) -> list[str]:
    """Names of every realm role, including the ones Keycloak creates for itself."""
    headers = {"Authorization": req.headers.get("Authorization")}
    roles: list = await _request("get", f"{_admin_url(settings)}/roles", headers, settings.oidc_ssl) or []

    return [role["name"] for role in roles if isinstance(role, dict) and role.get("name")]


def _role_error(exc: HTTPException) -> HTTPException:
    """Keycloak answers 403 when the caller's token lacks the role that allows changing realm roles."""
    if exc.status_code != 403:
        return exc
    return HTTPException(
        status_code=403,
        detail="Keycloak refused the request: your account needs the 'manage-realm' role "
        "of the realm's 'realm-management' client to add or remove realm roles.",
    )


async def create_keycloak_role(req: Request, role: str, settings: Settings) -> bool:
    """Create a realm role. Returns False when a realm role with that name already exists."""
    headers = {"Authorization": req.headers.get("Authorization")}

    try:
        await _request("post", f"{_admin_url(settings)}/roles", headers, settings.oidc_ssl, {"name": role})
    except HTTPException as exc:
        if exc.status_code == 409:
            return False
        raise _role_error(exc) from exc

    return True


async def delete_keycloak_role(req: Request, role: str, settings: Settings) -> bool:
    """Delete a realm role. Keycloak also removes it from every user, group and composite role
    that had it. Returns False when no realm role with that name exists."""
    headers = {"Authorization": req.headers.get("Authorization")}
    url: str = f"{_admin_url(settings)}/roles/{quote(role, safe='')}"

    try:
        await _request("delete", url, headers, settings.oidc_ssl)
    except HTTPException as exc:
        if exc.status_code == 404:
            return False
        raise _role_error(exc) from exc

    return True
