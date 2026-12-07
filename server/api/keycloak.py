import asyncio

import httpx
from fastapi import Request

from api.http import BearerAuth, request
from api.oidc import get_token
from startup.env import Settings


async def _request(method: str, url: str, auth: httpx.Auth, verify: bool, payload: dict | None = None) -> list:
    return await request(method=method, url=url, auth=auth, headers={}, verify=verify, json=payload)


def _admin_url(settings: Settings) -> str:
    issuer_parts = settings.oidc_issuer.split("/")
    base_url = f"{issuer_parts[0]}//{issuer_parts[2]}"
    return f"{base_url}/admin/realms/{issuer_parts[-1]}"


async def _get_auth(req: Request, settings: Settings) -> BearerAuth:
    client_secret = settings.oidc_client_secret.get_secret_value()
    if settings.oidc_issuer and settings.oidc_client_id and client_secret:
        token = await get_token(
            {
                "url": settings.oidc_issuer.rstrip("/"),
                "ssl": settings.oidc_ssl,
                "client_id": settings.oidc_client_id,
                "client_secret": client_secret,
            }
        )
        return BearerAuth(token)

    token = req.headers.get("Authorization", "")
    return BearerAuth(token.removeprefix("Bearer "))


async def get_keycloak_users(req: Request, group_list: list, settings: Settings) -> list:
    if not group_list:
        return []

    auth = await _get_auth(req, settings)
    ssl_verify: bool = settings.oidc_ssl
    admin_url: str = _admin_url(settings)

    if "all" in group_list:
        return await _request("get", f"{admin_url}/users", auth, ssl_verify)

    results = await asyncio.gather(
        *[_request("get", f"{admin_url}/roles/{group}/users", auth, ssl_verify) for group in group_list]
    )
    return [user for group_users in results for user in group_users]


async def get_keycloak_roles(req: Request, settings: Settings) -> list[str]:
    """Names of every realm role, including the ones Keycloak creates for itself."""
    auth = await _get_auth(req, settings)
    roles: list = await _request("get", f"{_admin_url(settings)}/roles", auth, settings.oidc_ssl) or []

    return [role["name"] for role in roles if isinstance(role, dict) and role.get("name")]
