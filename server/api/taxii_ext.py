import time
from typing import Any

import httpx
from fastapi import HTTPException, Request

from api.taxii import _get_headers, _get_verify
from logger import log_api


async def _request(method: str, url: str, conf: dict, req: Request, payload: dict[str, Any] | None = None) -> dict:
    headers: dict[str, str] = await _get_headers(conf, req)
    verify: bool = _get_verify(conf)

    start_time: float = time.perf_counter()
    status_code: int = 0
    message: str = ""
    async with httpx.AsyncClient(verify=verify) as client:
        try:
            response: httpx.Response = await client.request(method=method, url=url, headers=headers, json=payload)
            status_code: int = response.status_code
            response.raise_for_status()

            return response.json()
        except httpx.RequestError as exc:
            message: str = str(exc)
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


def _get_ext_version(conf: dict) -> str:
    if "ext_version" not in conf:
        raise HTTPException(status_code=404, detail="Ext version not found.")
    return conf["ext_version"]


async def search(conf: dict, req: Request) -> dict:
    ext_version: str = _get_ext_version(conf)

    url = f"{conf['url']}/ext/{ext_version}/search"

    return await _request("get", url, conf, req)
