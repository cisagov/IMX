from typing import Any

from fastapi import APIRouter, Depends, Request
from pydantic import BaseModel

from controllers.misp_submissions import get_misp_submissions
from controllers.taxii_submissions import (
    get_stats,
    get_submission_by_doc_id,
    get_submission_by_status_id,
    get_taxii_submissions,
    search_taxii_submissions,
)
from controllers.user import format_user_profile, get_selected_usernames
from startup.auth import get_current_user

router = APIRouter(prefix="/submissions", tags=["submissions"])


class TaxiiGetByIdParams(BaseModel):
    doc_id: str


@router.get("/taxii/doc")
async def get_by_id(params: TaxiiGetByIdParams = Depends()) -> dict:
    return await get_submission_by_doc_id(params.doc_id)


class TaxiiGetByStatusIdParams(BaseModel):
    status_id: str


@router.get("/taxii/status")
async def get_by_status_id(params: TaxiiGetByStatusIdParams = Depends()) -> dict:
    return await get_submission_by_status_id(params.status_id)


class TaxiiStatsParams(BaseModel):
    user: str


@router.get("/taxii/stats")
async def stats(params: TaxiiStatsParams = Depends()) -> dict:
    data: dict = await get_stats(params.user)
    return {"data": data}


class TaxiiPageParams(BaseModel):
    page: int
    users: str = ""
    group: str | None = None


@router.get("/taxii")
async def get_taxii(
    req: Request, params: TaxiiPageParams = Depends(), user: dict[str, Any] = Depends(get_current_user)
) -> dict:
    users_list: list = await get_selected_usernames(req, format_user_profile(user), params.users, params.group)

    data: dict = await get_taxii_submissions(users_list, params.page)
    return {"data": data}


class TaxiiSearchParams(BaseModel):
    query: str


@router.get("/taxii/search")
async def search_taxii(params: TaxiiSearchParams = Depends(), user: dict[str, Any] = Depends(get_current_user)) -> dict:
    username: str = format_user_profile(user)["username"]

    data: dict = await search_taxii_submissions(username, params.query)
    return {"data": data}


class MispFromParams(BaseModel):
    from_: int
    users: str = ""
    group: str | None = None


@router.get("/misp")
async def get_misp(
    req: Request, params: MispFromParams = Depends(), user: dict[str, Any] = Depends(get_current_user)
) -> dict:
    users_list: list = await get_selected_usernames(req, format_user_profile(user), params.users, params.group)

    res: dict = await get_misp_submissions(params.from_, "+".join(users_list))

    return {"data": res["data"], "hasMore": res["hasMore"]}
