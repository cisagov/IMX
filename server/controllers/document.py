from typing import Any

from fastapi import UploadFile


async def process_document_upload(file: UploadFile, description: str | None = None) -> dict[str, Any]:
    """Process an uploaded document or file, capturing metadata and validating intake."""
    contents: bytes = await file.read()
    size_bytes: int = len(contents)
    await file.seek(0)

    return {
        "filename": file.filename,
        "content_type": file.content_type,
        "size_bytes": size_bytes,
        "description": description,
        "status": "received",
    }


def process_form_data(title: str, content: str, category: str | None = None) -> dict[str, Any]:
    """Process standard form submissions."""
    return {
        "title": title,
        "content": content,
        "category": category or "general",
        "status": "processed",
    }
