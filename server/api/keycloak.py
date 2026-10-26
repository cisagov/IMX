import asyncio
import ssl
import time
from urllib.parse import urlsplit

import httpx
from fastapi import HTTPException, Request

from logger import log_api
from startup.env import Settings


async def _request(method: str, url: str, headers: dict, payload: dict | None = None) -> list:
    start_time: float = time.perf_counter()
    status_code: int = 0
    message: str = ""

    ssl_context = ssl.create_default_context()
    async with httpx.AsyncClient(verify=ssl_context) as client:
        try:
            response: httpx.Response = await client.request(method=method, url=url, headers=headers, json=payload)
            status_code: int = response.status_code
            response.raise_for_status()

            return response.json()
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


async def get_keycloak_users(req: Request, group_list: list, settings: Settings) -> list:
    if not group_list:
        return []

    headers = {"Authorization": req.headers.get("Authorization")}
    if urlsplit(settings.oidc_issuer).scheme != "https":
        raise HTTPException(status_code=500, detail="OIDC issuer must use HTTPS")
    issuer_parts = settings.oidc_issuer.split("/")
    base_url = f"{issuer_parts[0]}//{issuer_parts[2]}"
    admin_url = f"{base_url}/admin/realms/{issuer_parts[-1]}"

    if "all" in group_list:
        return await _request("get", f"{admin_url}/users", headers)

    results = await asyncio.gather(
        *[_request("get", f"{admin_url}/roles/{group}/users", headers) for group in group_list]
    )
    return [user for group_users in results for user in group_users]
