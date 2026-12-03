import hashlib
import ssl
import time
from functools import lru_cache
from typing import Any

from jwt import PyJWKClient

from api.http import request
from startup.env import Settings

_TOKEN_CACHE: dict[bytes, tuple[str, float]] = {}
_TOKEN_EXPIRY_BUFFER_SECONDS = 30.0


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
    url = str(conf.get("url", ""))
    client_id = str(conf.get("client_id", ""))
    client_secret = str(conf.get("client_secret", ""))
    ssl_verify: bool = conf.get("ssl", True)

    cache_key = hashlib.sha256(f"{url}\0{client_id}\0{client_secret}\0{ssl_verify}".encode()).digest()
    now = time.monotonic()
    cached = _TOKEN_CACHE.get(cache_key)
    if cached is not None and cached[1] > now:
        return cached[0]

    discovery_res: dict = await discovery(conf)

    token_endpoint = discovery_res.get("token_endpoint", "")
    headers: dict = {"Content-Type": "application/x-www-form-urlencoded"}
    payload: dict = {
        "grant_type": "client_credentials",
        "client_id": client_id,
        "client_secret": client_secret,
        "scope": "openid profile",
    }
    token_res: dict = await _request("post", token_endpoint, headers, ssl_verify, payload)
    access_token = str(token_res.get("access_token", ""))
    expires_in = token_res.get("expires_in")
    if access_token and isinstance(expires_in, (int, float)) and expires_in > _TOKEN_EXPIRY_BUFFER_SECONDS:
        _TOKEN_CACHE[cache_key] = (access_token, now + float(expires_in) - _TOKEN_EXPIRY_BUFFER_SECONDS)
    return access_token
