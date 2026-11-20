from typing import Any

import jwt
from fastapi import HTTPException, status
from fastapi.security.utils import get_authorization_scheme_param
from starlette.requests import Request

from api.oidc import get_jwks_client, healthcheck
from startup.env import Settings


async def authenticate(request: Request, settings: Settings) -> dict[str, Any]:
    if not settings.oidc_issuer:
        raise HTTPException(
            status_code=status.HTTP_500_INTERNAL_SERVER_ERROR,
            detail="OIDC issuer URL is not configured in settings",
        )

    auth_header = request.headers.get("Authorization")
    scheme, token = get_authorization_scheme_param(auth_header)

    if scheme.lower() != "bearer" or not token:
        raise HTTPException(
            status_code=status.HTTP_401_UNAUTHORIZED,
            detail="Missing or invalid Bearer authentication token",
            headers={"WWW-Authenticate": "Bearer"},
        )

    try:
        jwks_client = await get_jwks_client(
            settings.oidc_issuer,
            ssl_verify=settings.oidc_ssl,
        )
        signing_key = jwks_client.get_signing_key_from_jwt(token)

        decode_kwargs: dict[str, Any] = {
            "algorithms": settings.oidc_algorithms,
            "issuer": settings.oidc_issuer.rstrip("/"),
            "options": {"verify_exp": True, "verify_aud": False},
        }

        payload = jwt.decode(token, signing_key.key, **decode_kwargs)
    except jwt.PyJWKClientConnectionError as exc:
        raise HTTPException(
            status_code=status.HTTP_502_BAD_GATEWAY,
            detail=f"Unable to verify token with identity provider: {exc}",
        ) from exc
    except jwt.ExpiredSignatureError:
        raise HTTPException(
            status_code=status.HTTP_401_UNAUTHORIZED,
            detail="Token has expired",
            headers={"WWW-Authenticate": 'Bearer error="invalid_token"'},
        )
    except jwt.PyJWTError as exc:
        raise HTTPException(
            status_code=status.HTTP_401_UNAUTHORIZED,
            detail=f"Token validation failed: {str(exc)}",
            headers={"WWW-Authenticate": 'Bearer error="invalid_token"'},
        )
    if payload.get("azp") != settings.oidc_client_id and payload.get("aud") != settings.oidc_client_id:
        raise HTTPException(
            status_code=status.HTTP_401_UNAUTHORIZED,
            detail="Token audience or authorized party is invalid",
            headers={"WWW-Authenticate": 'Bearer error="invalid_token"'},
        )
    payload["auth_mode"] = "oidc"
    return payload


async def check(app_settings: Settings) -> int:
    try:
        await healthcheck(app_settings)
        return 200
    except:  # noqa: E722
        return 500
