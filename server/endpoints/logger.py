import uuid
from typing import Any

from fastapi import APIRouter, Depends, Request
from pydantic import BaseModel

from controllers.user import format_user_profile
from logger import log_forward
from startup.auth import get_current_user

router = APIRouter(tags=["logging"])


class Log(BaseModel):
    reqUrl: str
    reqBody: str
    reqMethod: str
    reqHeaders: str
    origin: str
    authType: str
    user: str
    resStatus: int
    resTime: str
    resBody: str | None = None
    resMessage: str | None = None


class LoggingPayload(BaseModel):
    target: str
    log: Log


@router.post("/logging")
async def forward_log(payload: LoggingPayload, req: Request, user: dict[str, Any] = Depends(get_current_user)) -> dict:
    request_id: str = req.headers.get("X-Request-ID") or str(uuid.uuid4())
    user_data: dict = format_user_profile(user)

    log_forward(payload.target, payload.log.model_dump(), request_id, user_data.get("username"))

    return {"message": "Log posted"}
