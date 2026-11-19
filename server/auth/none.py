from starlette.requests import Request

from startup.env import Settings


async def authenticate(request: Request, settings: Settings) -> dict:
    return {
        "sub": "anonymous",
        "username": "anonymous",
        "roles": ["imx-admin"],
        "auth_mode": "none",
    }


async def check(app_settings: Settings) -> int:
    return 0
