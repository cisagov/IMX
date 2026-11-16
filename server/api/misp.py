import json
import time
from datetime import UTC, datetime
from typing import Any

import httpx
from fastapi import HTTPException

from controllers.conversion.misp_stix import convert_misp
from db import create_index, delete_doc, get_index, post_doc, search_docs, update_doc
from logger import log_api
from startup.env import Settings


def _api_headers(api: str) -> dict:
    """Build JSON request headers authorized with the given MISP API key."""
    return {
        "Accept": "application/json",
        "Content-Type": "application/json",
        "Authorization": api,
    }


def _get_headers(settings) -> dict:
    """Build request headers using the default MISP API key from settings."""
    return _api_headers(settings.misp_key.get_secret_value())


async def _ensure_index(index: str) -> None:
    """Create the index if it does not exist. Re-raises any non-404 lookup error."""
    try:
        await get_index(index)
    except HTTPException as exc:
        if exc.status_code != 404:
            raise
        await create_index(index)


async def _request(
    method: str,
    url: str,
    settings: Settings,
    payload: dict[str, Any] | None = None,
    custom_headers: dict | None = None,
) -> dict:
    """Send an HTTP request to MISP and return the JSON body ({} for empty/204 responses).

    Uses custom_headers if given, otherwise the default settings key. Every call is logged via log_api.
    Raises HTTPException: 404 if the resource is not found, 500 on connection errors,
    or the upstream status code for other HTTP errors.
    """
    if custom_headers:
        headers = custom_headers
    else:
        headers: dict = _get_headers(settings)

    start_time: float = time.perf_counter()
    status_code: int = 0
    message: str = ""
    async with httpx.AsyncClient(verify=settings.misp_ssl, timeout=10) as client:
        try:
            response: httpx.Response = await client.request(method=method, url=url, headers=headers, json=payload)
            status_code: int = response.status_code
            response.raise_for_status()

            if response.status_code == 204 or not response.content:
                return {}
            else:
                return response.json()
        except httpx.RequestError as exc:
            message: str = str(exc) or "HTTP request error"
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


async def get_misp_event(indicators: list, settings: Settings) -> list:
    """Search the default MISP server for each indicator and convert matching Events to STIX.

    Returns a list of {"misp": event, "stix": bundle, "value": indicator value}.
    Indicators that fail are logged and skipped.
    """
    results = []
    url = f"{settings.misp_url}events/restSearch"

    def remove_property_mutable(obj: Any, target_key: str) -> None:
        """Recursively delete target_key from all nested dicts in obj, in place."""
        if isinstance(obj, dict):
            if target_key in obj:
                del obj[target_key]
            for key in list(obj.keys()):
                remove_property_mutable(obj[key], target_key)
        elif isinstance(obj, list):
            for item in obj:
                remove_property_mutable(item, target_key)

    for indicator in indicators:
        try:
            misp_resp_data = await _request("POST", url, settings, payload=indicator)

            if misp_resp_data and "response" in misp_resp_data:
                for misp_resp in misp_resp_data["response"]:
                    remove_property_mutable(misp_resp, "distribution")

                    stix_str = convert_misp(misp_resp)
                    try:
                        stix_data = json.loads(stix_str)
                    except (json.JSONDecodeError, TypeError):
                        stix_data = {}

                    results.append(
                        {
                            "misp": misp_resp,
                            "stix": stix_data,
                            "value": indicator.get("value"),
                        }
                    )
        except Exception as e:
            print(f"Misp Indicator {indicator} error: {e}")
            continue

    return results


async def get_misp_server(user: str, settings: Settings) -> list:
    """Return the default MISP server from settings (if configured) followed by the user's saved servers."""
    index = "misp"

    mapped: list = []
    if settings.misp_url:
        mapped.append({"url": settings.misp_url, "api": settings.misp_key.get_secret_value()})

    try:
        result = await search_docs(index, {"user.keyword": user}, from_=0, size=100, allow_empty=True)
    except HTTPException as exc:
        print(f"Failed to retrieve MISP servers for {user}: {exc.detail}")
        return mapped

    hits = result.get("hits", {}).get("hits", []) if result else []
    for elem in hits:
        source = elem.get("_source", {}).copy()
        source["id"] = elem.get("_id")
        mapped.append(source)

    return mapped


async def post_misp_server(url: str, api: str, user: str) -> dict:
    """Add a MISP server for the user, or update it if the user already has one with the same URL."""
    index = "misp"

    await _ensure_index(index)

    doc = {
        "url": url,
        "api": api,
        "user": user,
    }

    servers = await search_docs(index, {"user.keyword": user}, from_=0, size=100, allow_empty=True)
    hits = servers.get("hits", {}).get("hits", []) if servers else []
    found_server = next((hit for hit in hits if hit.get("_source", {}).get("url") == url), None)

    if found_server:
        return await update_doc(index, found_server["_id"], doc)

    return await post_doc(index, doc)


async def post_misp_event(misp_event: dict, misp_url: str, api: str, settings: Settings) -> tuple[str, dict]:
    """Add an Event to a MISP server.

    MISP returns 404 when the event already exists; in that case the existing event is looked up by UUID.
    Returns ("Success" | "Duplicate", event data).
    """
    try:
        data = await _request(
            "POST", f"{misp_url}events/add", settings, payload=misp_event, custom_headers=_api_headers(api)
        )
        return "Success", data
    except HTTPException as exc:
        if exc.status_code != 404:
            raise

    uuid = misp_event.get("uuid") or misp_event.get("Event", {}).get("uuid")
    return "Duplicate", await get_misp_event_by_uuid(uuid, misp_url, api, settings)


async def get_misp_event_by_uuid(uuid: str, misp_url: str, api: str, settings: Settings) -> dict:
    """Search a MISP server for an Event by UUID. Returns {} if not found."""
    data = await _request(
        "POST", f"{misp_url}events/restSearch", settings, payload={"uuid": uuid}, custom_headers=_api_headers(api)
    )
    response = data.get("response") or []
    return response[0] if response else {}


async def post_misp_submission(user: str, submission: str, url: str, title: str) -> str:
    """Create a Pending submission record. Returns the new document id."""
    index = "misp-submissions"
    await _ensure_index(index)

    doc = {
        "@created_timestamp": datetime.now(UTC).isoformat(),
        "@updated_timestamp": None,
        "res": None,
        "url": url,
        "userID": user,
        "user": user,
        "docName": title,
        "status": "Pending",
        "misp": submission,
        "eventId": None,
    }

    result = await post_doc(index, doc)
    return result["_id"]


async def update_misp_submission(doc_id: str, status: str, resp: dict | None = None) -> dict:
    """Set a submission's status (and MISP response, if any). update_doc also sets @updated_timestamp."""
    data: dict[str, Any] = {"status": status}
    if resp:
        data["res"] = json.dumps(resp)
        data["eventId"] = resp.get("Event", {}).get("id")

    return await update_doc("misp-submissions", doc_id, data)


async def delete_misp_server(doc_id: str) -> dict:
    """Delete a MISP server document. Raises HTTPException(404) if the doc does not exist."""
    return await delete_doc("misp", doc_id)


async def misp_healthcheck(app_settings: Settings) -> int:
    url: str = f"{app_settings.misp_url}"
    try:
        await _request("get", url, app_settings)
        return 200
    except:  # noqa: E722
        return 500
