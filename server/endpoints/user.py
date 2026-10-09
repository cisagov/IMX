from typing import Any

from fastapi import APIRouter, Depends

from controllers.user import format_user_profile
from startup.auth import get_current_user
from startup.env import Settings, get_settings

router = APIRouter(prefix="/users", tags=["users"])


@router.get("/me")
def get_me(
    user: dict[str, Any] = Depends(get_current_user), settings: Settings = Depends(get_settings)
) -> dict[str, Any]:
    return format_user_profile(user, settings)
