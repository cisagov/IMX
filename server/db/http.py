import time
from typing import Any, Literal, overload

import httpx
from fastapi import HTTPException

from logger import log_db


@overload
async def request(
    method: str,
    url: str,
    headers: dict[str, str],
    auth: httpx.Auth | None = None,
    params: dict[str, Any] | None = None,
    json: dict[str, Any] | None = None,
    allow_empty: Literal[False] | None = False,
) -> dict: ...


@overload
async def request(
    method: str,
    url: str,
    headers: dict[str, str],
    auth: httpx.Auth | None = None,
    params: dict[str, Any] | None = None,
    json: dict[str, Any] | None = None,
    allow_empty: bool | None = False,
) -> dict | None: ...


async def request(
    method: str,
    url: str,
    headers: dict[str, str],
    auth: httpx.Auth | None = None,
    params: dict[str, Any] | None = None,
    json: dict[str, Any] | None = None,
    allow_empty: bool | None = False,
) -> dict | None:
    start_time: float = time.perf_counter()
    status_code: int = 0
    message: str = ""
    async with httpx.AsyncClient() as client:
        try:
            response: httpx.Response = await client.request(
                method=method,
                url=url,
                headers=headers,
                auth=auth,
                params=params,
                json=json,
            )
            status_code = response.status_code
            response.raise_for_status()

            return response.json()
        except httpx.RequestError as exc:
            message = str(exc) or "HTTP request error"
            status_code = 500
            raise HTTPException(status_code=500, detail=f"An error occurred while requesting: {url}")
        except httpx.HTTPStatusError as exc:
            message = str(exc.response.text)
            status_code = exc.response.status_code
            message_is_empty_string: str = "@created_timestamp"

            if message_is_empty_string in message:
                if allow_empty:
                    return None
                raise HTTPException(status_code=404, detail=f"Resource not found at: {url}")

            match status_code:
                case 401:
                    raise HTTPException(status_code=401, detail=f"Unauthenticated at: {url}")
                case 403:
                    raise HTTPException(status_code=403, detail=f"Unauthorized at: {url}")
                case 404:
                    if allow_empty:
                        return None
                    raise HTTPException(status_code=404, detail=f"Resource not found at: {url}")
                case _:
                    raise HTTPException(
                        status_code=status_code,
                        detail=f"An error occurred while requesting: {url}",
                    )
        except ValueError as exc:
            message = f"Returned an unexpected response at: {url}"
            raise HTTPException(status_code=502, detail=message) from exc
        finally:
            duration: float = (time.perf_counter() - start_time) * 1000
            log_db(method=method, url=url, status_code=status_code, duration_ms=duration, message=message)
