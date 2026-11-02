from fastapi import APIRouter, Depends, Request
from pydantic import BaseModel

from controllers.misp import retrieve_misp_event
from startup.env import Settings, get_settings

router = APIRouter(prefix="/misp", tags=["misp"])


class MispEventPayload(BaseModel):
    indicators: list


@router.post("/search-event")
async def get_misp_event(req: Request, payload: MispEventPayload, settings: Settings = Depends(get_settings)) -> list:
    return await retrieve_misp_event(payload.indicators, settings, req)
