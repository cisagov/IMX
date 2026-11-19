import base64
from urllib.parse import quote

import httpx

from api.http import ApiKeyAuth, request
from startup.env import Settings


def _get_headers() -> dict:
    return {"accept": "application/json"}


async def _request(path: str, settings: Settings, params: dict | None = None) -> dict:
    url = f"{settings.vt_url.rstrip('/')}/api/v3/{path}"
    headers: dict = _get_headers()
    key = base64.b64decode(settings.vt_key.get_secret_value(), validate=True).decode()
    auth: httpx.Auth = ApiKeyAuth(api_key=key, header_name="x-apikey")

    return await request(method="get", url=url, auth=auth, verify=settings.vt_ssl, headers=headers, params=params)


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
