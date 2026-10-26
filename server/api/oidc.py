import ssl
import time
from functools import lru_cache
from urllib.parse import urlsplit

import httpx
from jwt import PyJWKClient, PyJWKClientConnectionError

from logger import log_api


@lru_cache(maxsize=4)
def get_jwks_client(issuer_url: str) -> PyJWKClient:
    issuer = issuer_url.rstrip("/")
    if urlsplit(issuer).scheme != "https":
        raise PyJWKClientConnectionError("OIDC issuer must use HTTPS")
    discovery_url = f"{issuer}/.well-known/openid-configuration"
    ssl_context = ssl.create_default_context()

    start_time = time.perf_counter()
    status_code = 0
    try:
        with httpx.Client(verify=ssl_context, timeout=10.0) as client:
            response = client.get(discovery_url)
            status_code = response.status_code
            response.raise_for_status()
            jwks_uri = response.json()["jwks_uri"]
    except httpx.HTTPStatusError as exc:
        if exc.response.status_code != 404:
            raise PyJWKClientConnectionError("Unable to retrieve OIDC discovery metadata") from exc
        jwks_uri = f"{issuer}/.well-known/jwks.json"
    except (httpx.RequestError, ValueError, KeyError, TypeError) as exc:
        raise PyJWKClientConnectionError("Unable to retrieve OIDC discovery metadata") from exc
    finally:
        log_api(
            method="GET",
            url=discovery_url,
            status_code=status_code,
            duration_ms=(time.perf_counter() - start_time) * 1000,
        )

    if not isinstance(jwks_uri, str) or urlsplit(jwks_uri).scheme != "https":
        raise PyJWKClientConnectionError("OIDC signing keys must use HTTPS")
    return PyJWKClient(jwks_uri, cache_keys=True, ssl_context=ssl_context)
