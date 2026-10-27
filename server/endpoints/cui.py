from fastapi import APIRouter, Depends, Request
from pydantic import BaseModel

from controllers.cui import delete_server, post_server, server
from startup.env import Settings, get_settings

router = APIRouter(prefix="/cui", tags=["cui"])


@router.get("/cui")
async def cui(req: Request, settings: Settings = Depends(get_settings)) -> list:
    return await server()


class CUIPayload(BaseModel):
    api: str
    collection: dict


@router.post("/cui")
async def create_cui(req: Request, payload: CUIPayload, settings: Settings = Depends(get_settings)) -> dict:
    return await post_server(payload.api, payload.collection)


@router.delete("/cui")
async def delete_cui(req: Request, settings: Settings = Depends(get_settings)) -> dict:
    return await delete_server()
