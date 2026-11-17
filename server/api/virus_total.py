import base64
import binascii
import time
from urllib.parse import quote

import httpx
from fastapi import HTTPException

from logger import log_api
from startup.env import Settings


def _get_headers(settings: Settings) -> dict:
    try:
        key = base64.b64decode(settings.vt_key.get_secret_value(), validate=True).decode()
    except (binascii.Error, UnicodeDecodeError) as exc:
        raise HTTPException(status_code=500, detail="VirusTotal key is not valid base64") from exc
    return {"accept": "application/json", "x-apikey": key}


async def _request(path: str, settings: Settings, params: dict | None = None) -> dict:
    url = f"{settings.vt_url.rstrip('/')}/api/v3/{path}"
    headers: dict = _get_headers(settings)

    start_time: float = time.perf_counter()
    status_code: int = 0
    message: str = ""
    async with httpx.AsyncClient(verify=settings.vt_ssl, timeout=10) as client:
        try:
            response: httpx.Response = await client.get(url, headers=headers, params=params)
            status_code: int = response.status_code
            response.raise_for_status()

            return response.json()
        except httpx.RequestError as exc:
            message: str = str(exc) or "HTTP request error"
            status_code: int = 502
            raise HTTPException(status_code=502, detail="An error occurred while contacting VirusTotal")
        except httpx.HTTPStatusError as exc:
            message: str = str(exc.response.text)
            status_code: int = exc.response.status_code
            if status_code == 404:
                raise HTTPException(status_code=404, detail="Resource not found in VirusTotal")
            if status_code == 403:
                raise HTTPException(status_code=403, detail="VirusTotal denied access to this resource")
            raise HTTPException(status_code=502, detail="An error occurred while contacting VirusTotal")
        finally:
            duration: float = (time.perf_counter() - start_time) * 1000
            log_api(method="get", url=url, status_code=status_code, duration_ms=duration, message=message)


def url_id(url: str) -> str:
    """VirusTotal identifies a URL report by the unpadded url-safe base64 of the URL."""
    return base64.urlsafe_b64encode(url.encode()).decode().rstrip("=")


async def get_object(settings: Settings, collection: str, obj_id: str, relationship: str | None = None) -> dict:
    path = f"{collection}/{quote(obj_id, safe='')}"
    if relationship:
        path += f"/{relationship}"
    return await _request(path, settings)


async def get_relationship(
    settings: Settings, collection: str, obj_id: str, relationship: str, limit: int, cursor: str | None
) -> dict:
    params: dict = {"limit": limit}
    if cursor:
        params["cursor"] = cursor
    return await _request(f"{collection}/{quote(obj_id, safe='')}/{relationship}", settings, params)


async def vt_healthcheck(app_settings: Settings) -> int:
    path: str = "domains/google.com"
    try:
        await _request(path, app_settings)
        return 200
    except:  # noqa: E722
        return 500
