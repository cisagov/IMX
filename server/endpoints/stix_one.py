"""STIX document conversion accepting JSON and browser forms."""

import json

from fastapi import APIRouter, Depends, HTTPException, Request
from fastapi.responses import Response
from starlette.concurrency import run_in_threadpool

from controllers.conversion.doc_factory import produce_csv, produce_doc, produce_xml
from startup.env import Settings, get_settings

router = APIRouter()
_VALID_FORMATS = {"txt", "csv", "xml", "ais", "json"}


def _convert(fmt: str, data: list) -> Response:
    try:
        if fmt == "txt":
            return Response(produce_doc(data), media_type="text/plain")
        if fmt == "csv":
            return Response(produce_csv(data), media_type="text/csv")
        output = produce_xml(data, fmt)
        return Response(
            output,
            media_type="application/json" if fmt == "json" else "application/xml",
        )
    except (ValueError, KeyError, TypeError, AttributeError) as exc:
        raise HTTPException(400, "Report contains invalid conversion data") from exc


@router.post("/stix_1")
async def stix_1(request: Request, settings: Settings = Depends(get_settings)) -> Response:
    try:
        content_type = request.headers.get("content-type", "").split(";", 1)[0].strip().lower()
        if content_type == "application/json" or content_type.endswith("+json"):
            payload = await request.json()
            if not isinstance(payload, dict):
                raise HTTPException(400, "JSON body must be an object")
            fmt, data = payload.get("format"), payload.get("data")
        else:
            form = await request.form(max_part_size=settings.max_upload_size)
            fmt = form.get("format")
            raw_data = form.get("data")
            if not isinstance(raw_data, str) or not raw_data:
                raise HTTPException(400, "Missing form field 'data'")
            data = json.loads(raw_data)
    except (json.JSONDecodeError, UnicodeDecodeError) as exc:
        raise HTTPException(400, "Request body invalid") from exc
    if not isinstance(fmt, str) or fmt not in _VALID_FORMATS:
        raise HTTPException(400, "Invalid or missing 'format'")
    if not isinstance(data, list):
        raise HTTPException(400, "'data' must be a JSON array")
    if any(not isinstance(item, dict) for item in data):
        raise HTTPException(400, "'data' entries must be JSON objects")
    return await run_in_threadpool(_convert, fmt, data)
