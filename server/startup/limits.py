from collections.abc import Callable

from fastapi import FastAPI, HTTPException, Request, Response
from fastapi.responses import JSONResponse
from starlette.middleware.base import BaseHTTPMiddleware
from starlette.types import ASGIApp

from logger import log_error
from startup.env import Settings, settings

# The client sends large text files to these routes in chunks, so they get a larger JSON limit
_IDENTIFY_TEXT_PATHS = frozenset({"/identify-stix", "/identify-stix-vt"})


class _PayloadLimitMiddleware(BaseHTTPMiddleware):
    """Middleware for enforcing maximum payload size limits on incoming HTTP requests."""

    def __init__(self, app: ASGIApp, app_settings: Settings = settings):
        super().__init__(app)
        self._settings = app_settings

    def _resolve_limit(self, content_type: str, path: str) -> int:
        """Resolve maximum permitted byte size based on Content-Type and route."""
        media_type = content_type.split(";", 1)[0].strip().lower()
        if media_type.startswith("multipart/form-data"):
            return self._settings.max_upload_size
        if media_type == "application/json" or media_type.endswith("+json"):
            if path in _IDENTIFY_TEXT_PATHS:
                return self._settings.max_identify_json_size
            return self._settings.max_json_size
        return self._settings.max_request_size

    def _payload_too_large_response(self, request: Request, message: str) -> JSONResponse:
        request_id = getattr(request.state, "request_id", None) or request.headers.get("X-Request-ID")
        log_error(
            error_type="PayloadTooLarge",
            message=message,
            status_code=413,
            request_id=request_id,
            app_settings=self._settings,
        )
        return JSONResponse(
            status_code=413,
            content={
                "error": "PayloadTooLarge",
                "status_code": 413,
                "message": message,
                "request_id": request_id,
            },
            headers={"X-Request-ID": request_id} if request_id else None,
        )

    async def dispatch(self, request: Request, call_next: Callable) -> Response:
        content_type = request.headers.get("content-type", "")
        limit = self._resolve_limit(content_type, request.url.path)

        # 1. Early rejection based on Content-Length header
        content_length_header = request.headers.get("content-length")
        if content_length_header is not None:
            try:
                content_length = int(content_length_header)
            except ValueError:
                content_length = 0

            if content_length > limit:
                return self._payload_too_large_response(
                    request, f"Request payload of {content_length} bytes exceeds limit of {limit} bytes"
                )

        # 2. Guard chunked and streaming requests by monitoring bytes received
        original_receive = request._receive
        bytes_received = 0

        async def limited_receive():
            nonlocal bytes_received
            message = await original_receive()
            if message["type"] == "http.request":
                bytes_received += len(message.get("body", b""))
                if bytes_received > limit:
                    raise HTTPException(
                        status_code=413,
                        detail=f"Request payload exceeds limit of {limit} bytes",
                    )
            return message

        request._receive = limited_receive

        try:
            return await call_next(request)
        except (HTTPException, ExceptionGroup) as exc:
            # Starlette task groups wrap receive errors as they cross middleware.
            cause: BaseException = exc
            while isinstance(cause, BaseExceptionGroup) and len(cause.exceptions) == 1:
                cause = cause.exceptions[0]
            if isinstance(cause, HTTPException) and cause.status_code == 413:
                return self._payload_too_large_response(request, str(cause.detail))
            raise


def setup_limits(app: FastAPI, app_settings: Settings = settings) -> None:
    """Register request payload limits on the FastAPI application."""
    app.add_middleware(_PayloadLimitMiddleware, app_settings=app_settings)
