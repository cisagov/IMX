import base64
import binascii
import hashlib
import os
import secrets
import ssl
import tempfile
import time
from typing import Any

import httpx
from cryptography.hazmat.primitives import serialization
from cryptography.hazmat.primitives.serialization import pkcs12
from fastapi import HTTPException

from logger import log_api

_PKCS12_SSL_CONTEXT_CACHE: dict[tuple[bytes, bool], ssl.SSLContext] = {}


def build_pkcs12_ssl_context(pkcs12_b64: str, password: str | None = None, verify: bool = True) -> ssl.SSLContext:
    """Build and cache an SSLContext configured with a base64-encoded PKCS#12 client certificate."""
    stripped = pkcs12_b64.strip()
    if not stripped:
        raise ValueError("PKCS#12 certificate data is required")

    password_str = password or ""
    cache_key = (
        hashlib.sha256(stripped.encode("utf-8") + b"\x00" + password_str.encode("utf-8")).digest(),
        verify,
    )
    cached = _PKCS12_SSL_CONTEXT_CACHE.get(cache_key)
    if cached is not None:
        return cached

    try:
        pkcs12_bytes = base64.b64decode("".join(stripped.split()), validate=True)
    except (binascii.Error, ValueError) as exc:
        raise ValueError("Invalid base64-encoded PKCS#12 certificate") from exc

    password_bytes = password_str.encode("utf-8") if password_str else None
    private_key, certificate, additional_certificates = pkcs12.load_key_and_certificates(pkcs12_bytes, password_bytes)
    if private_key is None or certificate is None:
        raise ValueError("PKCS#12 bundle must contain both a certificate and a private key")

    ephemeral_password = secrets.token_hex(32).encode("ascii")
    pem_chunks = [certificate.public_bytes(serialization.Encoding.PEM)]
    if additional_certificates:
        pem_chunks.extend(cert.public_bytes(serialization.Encoding.PEM) for cert in additional_certificates)
    pem_chunks.append(
        private_key.private_bytes(
            encoding=serialization.Encoding.PEM,
            format=serialization.PrivateFormat.PKCS8,
            encryption_algorithm=serialization.BestAvailableEncryption(ephemeral_password),
        )
    )

    context = httpx.create_ssl_context(verify=verify)
    tmp_path: str | None = None
    try:
        with tempfile.NamedTemporaryFile(mode="wb", suffix=".pem", delete=False) as tmp_file:
            tmp_path = tmp_file.name
            os.chmod(tmp_path, 0o600)
            for chunk in pem_chunks:
                tmp_file.write(chunk)
        context.load_cert_chain(certfile=tmp_path, password=ephemeral_password)
    finally:
        if tmp_path is not None:
            try:
                os.unlink(tmp_path)
            except OSError:
                pass

    _PKCS12_SSL_CONTEXT_CACHE[cache_key] = context
    return context


def _format_exception(exc: BaseException) -> str:
    """Format an exception and its cause chain into a concise diagnostic string."""
    parts: list[str] = []
    current: BaseException | None = exc
    seen: set[int] = set()
    while current is not None and id(current) not in seen:
        seen.add(id(current))
        text = str(current).strip()
        parts.append(f"{type(current).__name__}: {text}" if text else type(current).__name__)
        current = current.__cause__ or current.__context__
    return " <- ".join(parts)


async def request(
    method: str,
    url: str,
    verify: bool | ssl.SSLContext,
    headers: dict[str, str],
    auth: httpx.Auth | None = None,
    data: Any | None = None,
    json: dict[str, Any] | list | None = None,
    params: dict | None = None,
    include_headers: bool = False,
    timeout: float | None = 5.0,
) -> Any:
    start_time: float = time.perf_counter()
    status_code: int = 0
    message: str = ""
    async with httpx.AsyncClient(verify=verify) as client:
        try:
            response: httpx.Response = await client.request(
                method=method, url=url, auth=auth, headers=headers, data=data, json=json, params=params, timeout=timeout
            )
            status_code: int = response.status_code
            response.raise_for_status()

            body: Any = {}

            if status_code != 204 and response.content:
                body = response.json()

            if include_headers:
                return body, response.headers

            return body
        except httpx.RequestError as exc:
            message = _format_exception(exc)
            status_code = 500
            raise HTTPException(status_code=500, detail=f"An error occurred while requesting: {url}") from exc
        except httpx.HTTPStatusError as exc:
            status_code = exc.response.status_code
            message = exc.response.text.strip() or f"{status_code} {exc.response.reason_phrase}".strip()

            match status_code:
                case 401:
                    raise HTTPException(status_code=401, detail=f"Unauthenticated at: {url}") from exc
                case 403:
                    raise HTTPException(status_code=403, detail=f"Unauthorized at: {url}") from exc
                case 404:
                    raise HTTPException(status_code=404, detail=f"Resource not found at: {url}") from exc
                case _:
                    raise HTTPException(
                        status_code=status_code,
                        detail=f"An error occurred while requesting: {url}",
                    ) from exc
        except ValueError as exc:
            detail = f"Returned an unexpected response at: {url}"
            status_code = 502
            message = f"{detail} ({_format_exception(exc)})"
            raise HTTPException(status_code=502, detail=detail) from exc
        except Exception as exc:
            status_code = 500
            message = _format_exception(exc)
            raise
        finally:
            duration: float = (time.perf_counter() - start_time) * 1000
            log_api(method=method, url=url, status_code=status_code, duration_ms=duration, message=message)


class BearerAuth(httpx.Auth):
    def __init__(self, token: str):
        self.token = token

    def auth_flow(self, request: httpx.Request):
        request.headers["Authorization"] = f"Bearer {self.token}"
        yield request


class ApiKeyAuth(httpx.Auth):
    def __init__(self, api_key: str, header_name: str = "X-API-Key"):
        self.api_key = api_key
        self.header_name = header_name

    def auth_flow(self, request: httpx.Request):
        request.headers[self.header_name] = self.api_key
        yield request
