import time
from typing import Any

import httpx
from fastapi import HTTPException

from logger import log_api


async def request(
    method: str,
    url: str,
    verify: bool,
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
            message: str = str(exc)
            status_code: int = 500
            raise HTTPException(status_code=500, detail=f"An error occurred while requesting: {url}")
        except httpx.HTTPStatusError as exc:
            message: str = str(exc.response.text)
            status_code: int = exc.response.status_code

            match status_code:
                case 401:
                    raise HTTPException(status_code=401, detail=f"Unauthenticated at: {url}")
                case 403:
                    raise HTTPException(status_code=403, detail=f"Unauthorized at: {url}")
                case 404:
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
