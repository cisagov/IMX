import json
import time
from typing import Any

import httpx
from fastapi import HTTPException, Request

from controllers.conversion.misp_stix import convert_misp
from logger import log_api
from startup.env import Settings


def _get_headers(settings) -> dict:
    return {
        "Accept": "application/json",
        "Content-Type": "application/json",
        "Authorization": settings.misp_key.get_secret_value(),
    }


async def _request(
    method: str,
    url: str,
    settings: Settings,
    payload: dict[str, Any] | None = None,
    custom_headers: dict | None = None,
) -> dict:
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
            message: str = str(exc)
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


async def get_misp_event(indicators: list, settings: Settings, req: Request) -> list:
    results = []
    url = f"{settings.misp_url}events/restSearch"

    def remove_property_mutable(obj: Any, target_key: str) -> None:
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


async def get_misp_server() -> dict:
    return {}


async def get_misp_submission() -> list:
    return []


async def post_misp_server() -> dict:
    return {}


async def post_misp_submission() -> dict:
    return {}


async def delete_misp_server() -> dict:
    return {}
