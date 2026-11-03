import json

from api.misp import (
    delete_misp_server,
    get_misp_event,
    get_misp_server,
    post_misp_event,
    post_misp_server,
    post_misp_submission,
    update_misp_submission,
)
from startup.env import Settings


async def retrieve_misp_event(indicators: list, settings: Settings) -> list:
    return await get_misp_event(indicators, settings)


async def retrieve_misp_server(user: str, settings: Settings) -> list:
    return await get_misp_server(user, settings)


async def add_misp_server(url: str, api: str, user: str) -> dict:
    return await post_misp_server(url, api, user)


async def remove_misp_server(doc_id: str) -> dict:
    return await delete_misp_server(doc_id)


async def _try_update_submission(doc_id: str | None, status: str, resp: dict | None = None) -> None:
    if not doc_id:
        return
    try:
        await update_misp_submission(doc_id, status, resp)
    except Exception as e:
        print(f"Failed to update MISP submission {doc_id}: {e}")


async def export_misp_event(misp: str | dict, url: str, api: str, report: str, user: str, settings: Settings) -> dict:
    """Record a submission, push the Event to MISP, then mark the submission Success/Duplicate/Fail.

    A failure to record the submission does not block the export.
    """
    misp_str: str = misp if isinstance(misp, str) else json.dumps(misp)
    misp_event: dict = json.loads(misp_str)

    doc_id: str | None = None
    try:
        doc_id = await post_misp_submission(user, misp_str, url, report)
    except Exception as e:
        print(f"Failed to create MISP submission: {e}")

    try:
        status, data = await post_misp_event(misp_event, url, api, settings)
    except Exception:
        await _try_update_submission(doc_id, "Fail")
        raise

    await _try_update_submission(doc_id, status, data or None)
    return data
