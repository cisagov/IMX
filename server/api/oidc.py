import ssl
from functools import lru_cache
from typing import Any

from jwt import PyJWKClient

from api.http import request
from startup.env import Settings


async def _request(method: str, url: str, headers: dict, verify: bool, payload: dict | None = None) -> dict:
    return await request(method=method, url=url, headers=headers, verify=verify, data=payload)


@lru_cache(maxsize=4)
def _create_jwks_client(jwks_uri: str, ssl_verify: bool = True) -> PyJWKClient:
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


async def get_jwks_client(issuer_url: str, ssl_verify: bool = True) -> PyJWKClient:
    issuer: str = issuer_url.rstrip("/")
    try:
        conf: dict = {"url": issuer, "ssl": ssl_verify}
        res = await discovery(conf)
        jwks_uri: str = str(res["jwks_uri"])
    except:  # noqa: E722
        jwks_uri = f"{issuer}/.well-known/jwks.json"

    return _create_jwks_client(jwks_uri, ssl_verify)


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
