import asyncio

import httpx
from fastapi import Request

from api.http import BearerAuth, request
from startup.env import Settings


async def _request(method: str, url: str, auth: httpx.Auth, verify: bool, payload: dict | None = None) -> list:
    return await request(method=method, url=url, auth=auth, headers={}, verify=verify, json=payload)


async def get_keycloak_users(req: Request, group_list: list, settings: Settings) -> list:
    if not group_list:
        return []

    token = req.headers.get("Authorization", "")
    auth = BearerAuth(token.removeprefix("Bearer "))

    ssl_verify: bool = settings.oidc_ssl
    issuer_parts = settings.oidc_issuer.split("/")
    base_url = f"{issuer_parts[0]}//{issuer_parts[2]}"
    admin_url = f"{base_url}/admin/realms/{issuer_parts[-1]}"

    if "all" in group_list:
        return await _request("get", f"{admin_url}/users", auth, ssl_verify)

    results = await asyncio.gather(
        *[_request("get", f"{admin_url}/roles/{group}/users", auth, ssl_verify) for group in group_list]
    )
    return [user for group_users in results for user in group_users]
