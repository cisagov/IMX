"""MISP/STIX conversion using worker threads for synchronous parsers."""

import json

from fastapi import APIRouter, HTTPException, Request
from fastapi.responses import Response
from starlette.concurrency import run_in_threadpool

from controllers.conversion.misp_stix import convert_misp, convert_stix

router = APIRouter()


async def _json_object(request: Request) -> dict:
    content_type = request.headers.get("content-type", "").split(";", 1)[0].strip().lower()
    if content_type != "application/json" and not content_type.endswith("+json"):
        raise HTTPException(415, "Content-Type must be application/json")
    try:
        source = await request.json()
    except (json.JSONDecodeError, UnicodeDecodeError) as exc:
        raise HTTPException(400, "Request body invalid") from exc
    if not isinstance(source, dict):
        raise HTTPException(400, "JSON body must be an object")
    return source


@router.post("/misp-to-stix")
async def misp_to_stix(request: Request):
    source = await _json_object(request)
    output = await run_in_threadpool(convert_misp, source)
    return Response(output, media_type="application/json")


@router.post("/stix-to-misp")
async def stix_to_misp(request: Request):
    source = await _json_object(request)
    if not source:
        raise HTTPException(400, "Missing JSON Body")
    for field in ("bundle", "title", "producer"):
        if field not in source:
            raise HTTPException(400, f"Missing {field.title()} in Body")
    if not isinstance(source["bundle"], dict):
        raise HTTPException(400, "Bundle must be a JSON object")
    for field in ("title", "producer"):
        if not isinstance(source[field], str) or not source[field].strip():
            raise HTTPException(400, f"{field.title()} must be a nonempty string")
    output = await run_in_threadpool(convert_stix, source)
    return Response(output, media_type="application/json")
