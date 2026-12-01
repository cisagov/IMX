"""Identify STIX 2.1 content from prose and locally decoded documents."""

import json

from fastapi import APIRouter, Depends, HTTPException, Request
from starlette.concurrency import run_in_threadpool
from starlette.datastructures import UploadFile

from controllers.documents import DocumentExtractionError, extract_document_text
from controllers.extraction import identify_stix
from startup.env import Settings, get_settings

router = APIRouter()

# Matches the client's 10 MB upload chunk size
MAX_TEXT_CHARS = 10_485_760


@router.post("/identify-stix")
@router.post("/identify-stix-vt")
async def identify_text(request: Request) -> dict:
    content_type = request.headers.get("content-type", "").split(";", 1)[0].strip().lower()
    if content_type != "application/json" and not content_type.endswith("+json"):
        raise HTTPException(415, "Content-Type must be application/json")
    try:
        source = await request.json()
    except (json.JSONDecodeError, UnicodeDecodeError) as exc:
        raise HTTPException(400, "Request body invalid") from exc
    if not isinstance(source, dict) or not isinstance(source.get("text"), str):
        raise HTTPException(400, "Body must be a JSON object containing a string 'text'")
    if len(source["text"]) > MAX_TEXT_CHARS:
        raise HTTPException(413, "Text exceeds the extraction character limit")
    return {"objects": await run_in_threadpool(identify_stix, source["text"])}


def _identify_document(
    contents: bytes, filename: str, content_type: str | None, password: str | None, limit: int
) -> dict:
    try:
        text = extract_document_text(contents, filename, content_type, password, max_bytes=limit)
    except DocumentExtractionError as exc:
        raise HTTPException(exc.status_code, exc.detail) from exc
    return {"objects": identify_stix(text)}


@router.put("/identify-stix-file/{file_name}")
async def identify_file(request: Request, file_name: str, settings: Settings = Depends(get_settings)) -> dict:
    content_type = request.headers.get("content-type", "").split(";", 1)[0].strip().lower()
    if content_type != "multipart/form-data":
        raise HTTPException(415, "Content-Type must be multipart/form-data")
    async with request.form(max_files=1, max_fields=1, max_part_size=settings.max_upload_size) as form:
        upload = form.get("file")
        if not isinstance(upload, UploadFile):
            raise HTTPException(400, "Missing uploaded file in form field 'file'")
        password = form.get("password")
        if password is not None and not isinstance(password, str):
            raise HTTPException(400, "Form field 'password' must be a string")
        contents = await upload.read(settings.max_upload_size + 1)
        return await run_in_threadpool(
            _identify_document, contents, file_name, upload.content_type, password, settings.max_upload_size
        )
