"""Outbound Analyst1 REST calls. ``a1_url`` is the API base, e.g. ``https://host/api/1_0/``."""

import time
from urllib.parse import quote

import httpx
from fastapi import HTTPException

from logger import log_api
from startup.env import Settings

# Guards against a misbehaving upstream that keeps reporting more pages.
_MAX_INDICATOR_PAGES = 100
_INDICATOR_PAGE_SIZE = 100


def _path_id(value: str) -> str:
    return quote(str(value), safe="")


async def _request(path: str, settings: Settings, params: dict | None = None) -> dict:
    url = f"{settings.a1_url.rstrip('/')}/{path}"
    auth = httpx.BasicAuth(settings.a1_user, settings.a1_pass.get_secret_value())

    start_time: float = time.perf_counter()
    status_code: int = 0
    message: str = ""
    async with httpx.AsyncClient(verify=settings.a1_ssl, timeout=30) as client:
        try:
            response: httpx.Response = await client.get(
                url, auth=auth, params=params, headers={"accept": "application/json"}
            )
            status_code = response.status_code
            response.raise_for_status()

            return response.json()
        except httpx.RequestError as exc:
            message = str(exc) or "HTTP request error"
            status_code = 502
            raise HTTPException(status_code=502, detail="An error occurred while contacting Analyst1") from exc
        except httpx.HTTPStatusError as exc:
            message: str = str(exc.response.text)
            status_code = exc.response.status_code
            if status_code == 404:
                raise HTTPException(status_code=404, detail="Resource not found in Analyst1") from exc
            if status_code in (401, 403):
                raise HTTPException(status_code=403, detail="Analyst1 denied access to this resource") from exc
            raise HTTPException(status_code=502, detail="An error occurred while contacting Analyst1") from exc
        except ValueError as exc:
            message = "Analyst1 returned a non-JSON response"
            raise HTTPException(status_code=502, detail=message) from exc
        finally:
            duration: float = (time.perf_counter() - start_time) * 1000
            log_api(method="get", url=url, status_code=status_code, duration_ms=duration, message=message)


async def search_evidence(settings: Settings, search_term: str, page: int, page_size: int) -> dict:
    params = {
        "searchTerm": f"*{search_term}*",
        "indicatorValueOnlySearch": "true",
        "page": page,
        "pageSize": page_size,
    }
    return await _request("evidence/", settings, params)


async def get_evidence(settings: Settings, evidence_id: str) -> dict:
    return await _request(f"evidence/{_path_id(evidence_id)}", settings)


async def get_evidence_stix(settings: Settings, evidence_id: str) -> dict:
    return await _request(f"evidence/{_path_id(evidence_id)}/stix", settings, {"stixVersion": "v2_1"})


async def get_actor(settings: Settings, actor_id: str) -> dict:
    return await _request(f"actor/{_path_id(actor_id)}", settings)


async def get_evidence_indicators(settings: Settings, evidence_id: str, tolerate_errors: bool = False) -> list[dict]:
    """Collect every indicator of an evidence package across all result pages.

    With ``tolerate_errors`` a failed page ends the walk and returns what was collected,
    as the legacy Node ``getIndicatorFromA1`` did.
    """
    results: list[dict] = []
    page = 1
    while page <= _MAX_INDICATOR_PAGES:
        try:
            resp = await _request(
                f"evidence/{_path_id(evidence_id)}/indicator",
                settings,
                {"page": page, "pageSize": _INDICATOR_PAGE_SIZE},
            )
        except HTTPException:
            if not tolerate_errors:
                raise
            break
        if not isinstance(resp, dict) or not resp.get("results"):
            break
        results.extend(resp["results"])
        total_pages = resp.get("totalPages") or 0
        if total_pages <= (resp.get("page") or page):
            break
        page += 1
    return results


async def a1_healthcheck(app_settings: Settings) -> int:
    path: str = ""
    try:
        await _request(path, app_settings)
        return 200
    except:  # noqa: E722
        return 500
