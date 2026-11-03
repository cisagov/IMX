"""Analyst1 proxy; the browser never sees A1 credentials. A1 JSON is passed through unchanged."""

from typing import Annotated

from fastapi import APIRouter, Depends, HTTPException, Path, Query, Request
from fastapi.responses import Response
from pydantic import BaseModel, Field

from api.analyst1 import get_actor, get_evidence, get_evidence_indicators, get_evidence_stix, search_evidence
from controllers.analyst1 import get_stix_one
from startup.env import Settings, get_settings


def _require_enabled(settings: Settings = Depends(get_settings)) -> None:
    if not settings.a1_enabled or not settings.a1_url:
        raise HTTPException(503, "Analyst1 integration is not enabled")


router = APIRouter(prefix="/a1", tags=["analyst1"], dependencies=[Depends(_require_enabled)])

_Id = Annotated[str, Path(min_length=1, max_length=128)]


class EvidenceSearchParams(BaseModel):
    search_term: str = Field(min_length=1, max_length=1024)
    page: int = Field(default=1, ge=1)
    page_size: int = Field(default=10, ge=1, le=100)


@router.get("/evidence")
async def evidence_search(
    params: Annotated[EvidenceSearchParams, Query()], settings: Settings = Depends(get_settings)
) -> dict:
    return await search_evidence(settings, params.search_term, params.page, params.page_size)


@router.get("/evidence/{evidence_id}")
async def evidence(evidence_id: _Id, settings: Settings = Depends(get_settings)) -> dict:
    return await get_evidence(settings, evidence_id)


@router.get("/evidence/{evidence_id}/indicators")
async def evidence_indicators(evidence_id: _Id, settings: Settings = Depends(get_settings)) -> list[dict]:
    return await get_evidence_indicators(settings, evidence_id)


@router.get("/evidence/{evidence_id}/stix")
async def evidence_stix(evidence_id: _Id, settings: Settings = Depends(get_settings)) -> dict:
    return await get_evidence_stix(settings, evidence_id)


@router.get("/actor/{actor_id}")
async def actor(actor_id: _Id, settings: Settings = Depends(get_settings)) -> dict:
    return await get_actor(settings, actor_id)


# --- STIX 1.1 (legacy Node ``POST /get-stix-one``, kept at its original path and contract) ---


def _require_stix_one_enabled(settings: Settings = Depends(get_settings)) -> None:
    if not settings.a1_enabled or not settings.a1_url:
        raise HTTPException(403, "environment not configured for Stix 1.1. Requires A1 enabled")


stix_one_router = APIRouter(tags=["analyst1"], dependencies=[Depends(_require_stix_one_enabled)])


@stix_one_router.post("/get-stix-one")
async def stix_one(request: Request, settings: Settings = Depends(get_settings)) -> Response:
    try:
        body = await request.json()
    except ValueError as exc:
        raise HTTPException(400, "Request body invalid") from exc
    return Response(await get_stix_one(settings, body), media_type="application/xml")
