from fastapi import APIRouter, Depends, Request
from pydantic import AliasChoices, BaseModel, Field

from controllers.misp import (
    add_misp_server,
    export_misp_event,
    remove_misp_server,
    retrieve_misp_event,
    retrieve_misp_server,
)
from controllers.user import format_user_profile
from startup.auth import get_current_user
from startup.env import Settings, get_settings

router = APIRouter(prefix="/misp", tags=["misp"])


class MispEventPayload(BaseModel):
    indicators: list


@router.post("/search-event")
async def get_misp_event(payload: MispEventPayload, settings: Settings = Depends(get_settings)) -> list:
    return await retrieve_misp_event(payload.indicators, settings)


@router.get("/server")
async def get_misp_server(req: Request, settings: Settings = Depends(get_settings)) -> list:
    username: str = format_user_profile(get_current_user(req))["username"]
    return await retrieve_misp_server(username, settings)


class MispServerPayload(BaseModel):
    url: str
    api: str


@router.post("/server")
async def post_misp_server(payload: MispServerPayload, req: Request) -> dict:
    username: str = format_user_profile(get_current_user(req))["username"]
    return await add_misp_server(payload.url, payload.api, username)


class MispServerDeleteParams(BaseModel):
    doc_id: str


@router.delete("/server")
async def delete_misp_server(params: MispServerDeleteParams = Depends()) -> dict:
    return await remove_misp_server(params.doc_id)


class MispExportPayload(BaseModel):
    # Old Node clients sent "json"; the Angular client now sends "misp".
    misp: str | dict = Field(validation_alias=AliasChoices("misp", "json"))
    url: str
    api: str
    report: str


@router.post("/export")
async def post_misp_export(
    payload: MispExportPayload, req: Request, settings: Settings = Depends(get_settings)
) -> dict:
    username: str = format_user_profile(get_current_user(req))["username"]
    return await export_misp_event(payload.misp, payload.url, payload.api, payload.report, username, settings)
