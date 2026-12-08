from fastapi import APIRouter, BackgroundTasks, Depends, HTTPException, Request, Response
from pydantic import BaseModel

from controllers.config import get_taxii_conf, get_taxii_name_by_url
from controllers.taxii import (
    DATE_ADDED_LAST_HEADER,
    get_discovery,
    get_status,
    get_stix,
    get_stix_global,
    get_stix_manifests,
    init_connect,
    post_objects,
    remove_stix,
)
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


class DeleteStixPayload(BaseModel):
    id: str
    modified: str | None = None
    root_url: str
    col_id: str
    target: str


@router.post("/delete/stix")
async def delete_stix(req: Request, payload: DeleteStixPayload, settings: Settings = Depends(get_settings)) -> dict:
    taxii_conf: dict = get_taxii_conf(settings, payload.target)

    return await remove_stix(payload.root_url, payload.col_id, payload.id, payload.modified, taxii_conf, req)


class QueryStixPayload(BaseModel):
    target: str
    query: str
    root_url: str
    col_id: str


@router.post("/query/stix")
async def query_stix(
    req: Request, response: Response, payload: QueryStixPayload, settings: Settings = Depends(get_settings)
) -> dict:
    taxii_conf: dict = get_taxii_conf(settings, payload.target)

    stix_res, date_added_last = await get_stix(payload.root_url, payload.col_id, payload.query, taxii_conf, req)
    if date_added_last:
        response.headers[DATE_ADDED_LAST_HEADER] = date_added_last

    return stix_res


class GlobalPayload(BaseModel):
    target: str
    query: str
    body: dict
    root_url: str | None = None


@router.post("/query/global")
async def query_global(req: Request, payload: GlobalPayload, settings: Settings = Depends(get_settings)) -> dict:
    taxii_conf: dict = get_taxii_conf(settings, payload.target)

    return await get_stix_global(payload.root_url, payload.query, payload.body, taxii_conf, req)


class ManifestsPayload(BaseModel):
    target: str
    root_url: str
    col_id: str
    query: str


@router.post("/query/manifests")
async def query_manifests(req: Request, payload: ManifestsPayload, settings: Settings = Depends(get_settings)) -> dict:
    taxii_conf: dict = get_taxii_conf(settings, payload.target)

    return await get_stix_manifests(payload.root_url, payload.col_id, payload.query, taxii_conf, req)
