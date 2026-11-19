"""Outbound Analyst1 REST calls. ``a1_url`` is the API base, e.g. ``https://host/api/1_0/``."""

from urllib.parse import quote

import httpx
from fastapi import HTTPException

from api.http import request
from startup.env import Settings

# Guards against a misbehaving upstream that keeps reporting more pages.
_MAX_INDICATOR_PAGES = 100
_INDICATOR_PAGE_SIZE = 100


def _path_id(value: str) -> str:
    return quote(str(value), safe="")


async def _request(path: str, settings: Settings, params: dict | None = None) -> dict:
    url = f"{settings.a1_url.rstrip('/')}/{path}"
    auth = httpx.BasicAuth(settings.a1_user, settings.a1_pass.get_secret_value())
    headers = {"accept": "application/json"}

    return await request(
        method="get", url=url, auth=auth, verify=settings.a1_ssl, headers=headers, params=params, timeout=30.0
    )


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
