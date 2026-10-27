from fastapi import APIRouter, BackgroundTasks, Depends, HTTPException, Request
from pydantic import BaseModel

from controllers.config import get_taxii_conf, get_taxii_name_by_url
from controllers.taxii import get_discovery, get_status, init_connect, post_objects
from startup.env import Settings, get_settings

router = APIRouter(prefix="/taxii", tags=["taxii"])


class DiscoveryParams(BaseModel):
    target: str


@router.get("/connect")
async def connect(
    req: Request, params: DiscoveryParams = Depends(), settings: Settings = Depends(get_settings)
) -> dict:
    taxii_conf: dict = get_taxii_conf(settings, params.target)
    return await init_connect(taxii_conf, req)


@router.get("/discovery")
async def discovery(
    req: Request, params: DiscoveryParams = Depends(), settings: Settings = Depends(get_settings)
) -> dict:
    taxii_conf: dict = get_taxii_conf(settings, params.target)
    return await get_discovery(taxii_conf, req)


class PublishPayload(BaseModel):
    bundle: dict
    target: str
    root_url: str
    col_id: str
    doc_name: str


@router.post("/publish")
async def publish(
    payload: PublishPayload,
    req: Request,
    settings: Settings = Depends(get_settings),
) -> dict:
    taxii_conf: dict = get_taxii_conf(settings, payload.target)

    return await post_objects(payload.bundle, payload.root_url, payload.col_id, taxii_conf, req, payload.doc_name)


class StatusParams(BaseModel):
    root_url: str
    status_id: str
    poll: bool


@router.get("/status")
async def status(
    req: Request,
    background_tasks: BackgroundTasks,
    params: StatusParams = Depends(),
    settings: Settings = Depends(get_settings),
) -> dict:
    target: str = get_taxii_name_by_url(params.root_url)

    if "http" in target:
        raise HTTPException(status_code=404, detail="Resource not found.")

    taxii_conf: dict = get_taxii_conf(settings, target)
    return await get_status(taxii_conf, req, params.poll, params.root_url, params.status_id, background_tasks)
