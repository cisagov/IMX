import ssl
import time
from functools import lru_cache
from typing import Any

import httpx
from fastapi import HTTPException
from jwt import PyJWKClient

from logger import log_api
from startup.env import Settings


async def _request(method: str, url: str, headers: dict, verify: bool, payload: dict | None = None) -> dict:
    start_time: float = time.perf_counter()
    status_code: int = 0
    message: str = ""

    async with httpx.AsyncClient(verify=verify) as client:
        try:
            response: httpx.Response = await client.request(method=method, url=url, headers=headers, data=payload)
            status_code: int = response.status_code
            response.raise_for_status()

            return response.json()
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


@lru_cache(maxsize=4)
def get_jwks_client(issuer_url: str, ssl_verify: bool = True) -> PyJWKClient:
    issuer: str = issuer_url.rstrip("/")
    discovery_url: str = f"{issuer}/.well-known/openid-configuration"

    start_time: float = time.perf_counter()
    status_code: int = 0
    try:
        with httpx.Client(verify=ssl_verify, timeout=10.0) as client:
            response: httpx.Response = client.get(discovery_url)
            status_code: int = response.status_code

            response.raise_for_status()
            jwks_uri: str = response.json().get("jwks_uri")
    except Exception as exc:
        if isinstance(exc, httpx.HTTPStatusError):
            status_code: int = exc.response.status_code
        jwks_uri: str = f"{issuer}/.well-known/jwks.json"
    finally:
        duration_ms: float = (time.perf_counter() - start_time) * 1000
        log_api(
            method="GET",
            url=discovery_url,
            status_code=status_code,
            duration_ms=duration_ms,
        )

    ssl_context: ssl.SSLContext | None = None
    if not ssl_verify:
        ssl_context = ssl.create_default_context()
        ssl_context.check_hostname = False
        ssl_context.verify_mode = ssl.CERT_NONE

    return PyJWKClient(
        jwks_uri,
        cache_keys=True,
        ssl_context=ssl_context,
    )


async def discovery(conf: dict) -> dict:
    url: str = f"{conf.get('url', '')}/.well-known/openid-configuration"
    ssl_verify: bool = conf.get("ssl", True)

    return await _request("get", url, {}, ssl_verify)


async def healthcheck(app_settings: Settings) -> dict:
    conf: dict = {"url": app_settings.oidc_issuer, "ssl": app_settings.oidc_ssl}

    return await discovery(conf)


async def get_token(conf: dict[str, Any]) -> str:
    discovery_res: dict = await discovery(conf)

    token_endpoint = discovery_res.get("token_endpoint", "")
    headers: dict = {"Content-Type": "application/x-www-form-urlencoded"}
    payload: dict = {
        "grant_type": "client_credentials",
        "client_id": conf.get("client_id"),
        "client_secret": conf.get("client_secret"),
        "scope": "openid profile",
    }
    ssl_verify: bool = conf.get("ssl", True)
    token_res: dict = await _request("post", token_endpoint, headers, ssl_verify, payload)
    return str(token_res.get("access_token"))
