from typing import Any

from fastapi import APIRouter, Depends, Request
from pydantic import BaseModel

from controllers.alerts import get_alerts, get_unread_alerts, mark_as_read
from controllers.user import format_user_profile, get_user_index
from startup.auth import get_current_user

router = APIRouter(prefix="/alerts", tags=["Alerts"])


class GetParams(BaseModel):
    sort_key: str
    from_: int
    size: int


@router.get("")
async def get(from_: int, size: int, user: dict[str, Any] = Depends(get_current_user)) -> dict:
    index: str = get_user_index(format_user_profile(user))
    query_data: dict = {"feature.keyword": "alert"}

    return await get_alerts(index, query_data, size, from_)


@router.get("/unread")
async def get_unread(req: Request, user: dict[str, Any] = Depends(get_current_user)) -> dict:
    curr_user: dict = format_user_profile(user)
    index: str = get_user_index(curr_user)

    return await get_unread_alerts(index, curr_user, req)


class UpdatePayload(BaseModel):
    doc: dict
    doc_id: str


@router.put("")
async def update_alert(payload: UpdatePayload, user: dict[str, Any] = Depends(get_current_user)) -> dict:
    index: str = get_user_index(format_user_profile(user))

    return await mark_as_read(index, payload.doc_id)
