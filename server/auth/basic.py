import base64
import binascii
import secrets

from fastapi import HTTPException, status
from fastapi.security.utils import get_authorization_scheme_param
from starlette.requests import Request

from startup.env import Settings


async def authenticate(request: Request, settings: Settings) -> dict:
    auth_header = request.headers.get("Authorization")
    scheme, param = get_authorization_scheme_param(auth_header)

    if scheme.lower() != "basic" or not param:
        raise HTTPException(
            status_code=status.HTTP_401_UNAUTHORIZED,
            detail="Missing or invalid authentication credentials",
            headers={"WWW-Authenticate": 'Basic realm="restricted"'},
        )

    try:
        decoded = base64.b64decode(param).decode("utf-8")
        username, sep, password = decoded.partition(":")
        if not sep:
            raise ValueError("Invalid basic auth format")
    except (binascii.Error, UnicodeDecodeError, ValueError):
        raise HTTPException(
            status_code=status.HTTP_401_UNAUTHORIZED,
            detail="Invalid basic authentication credentials format",
            headers={"WWW-Authenticate": 'Basic realm="restricted"'},
        )

    is_username_valid = secrets.compare_digest(username, settings.basic_auth_username)
    is_password_valid = secrets.compare_digest(password, settings.basic_auth_password.get_secret_value())

    if not (is_username_valid and is_password_valid):
        raise HTTPException(
            status_code=status.HTTP_401_UNAUTHORIZED,
            detail="Invalid username or password",
            headers={"WWW-Authenticate": 'Basic realm="restricted"'},
        )

    return {
        "sub": username,
        "username": username,
        "roles": ["imx-admin"],
        "auth_mode": "basic",
    }


async def check(app_settings: Settings) -> int:
    return 0
