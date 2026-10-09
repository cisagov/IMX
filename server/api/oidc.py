import ssl
import time
from functools import lru_cache

import httpx
from jwt import PyJWKClient

from logger import log_api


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
