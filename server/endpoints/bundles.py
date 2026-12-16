from typing import Any

from fastapi import APIRouter, Depends, Request
from pydantic import BaseModel

from controllers.bundles import delete_bundle, get_bundles, post_bundle, update_bundle
from controllers.user import format_user_profile, get_selected_usernames
from startup.auth import get_current_user

router = APIRouter(prefix="/bundles", tags=["bundles"])


class GetParams(BaseModel):
    sort: str
    from_: int
    size: int
    users: str = ""
    group: str | None = None
    query: str


@router.get("")
async def get(req: Request, params: GetParams = Depends(), user: dict[str, Any] = Depends(get_current_user)) -> dict:
    users_list: list = await get_selected_usernames(req, format_user_profile(user), params.users, params.group)

    data: dict = await get_bundles(params.sort, params.from_, params.size, params.query, users_list)

    return {"data": data}


class PostPayload(BaseModel):
    bundle: list
    new_version_objects: list
    publication_server: str
    publication_root: str
    publication_status: str
    name: str
    tlp: str
    submission_id: str
    internal_status: str
    created: str
    modified: str


@router.post("")
async def post(payload: PostPayload, user: dict[str, Any] = Depends(get_current_user)) -> dict:
    return await post_bundle(payload.model_dump(), format_user_profile(user))


class DeleteParams(BaseModel):
    doc_id: str


@router.delete("")
async def delete(params: DeleteParams = Depends()) -> dict:
    return await delete_bundle(params.doc_id)


class UpdatePayload(BaseModel):
    bundle: dict
    doc_id: str


@router.put("")
async def put(payload: UpdatePayload) -> dict:
    return await update_bundle(payload.bundle, payload.doc_id)
