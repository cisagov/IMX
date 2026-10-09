import traceback

from fastapi import FastAPI, Request
from fastapi.exceptions import RequestValidationError
from fastapi.responses import JSONResponse
from starlette.exceptions import HTTPException as StarletteHTTPException

from logger import log_error
from startup.env import Settings, settings


def setup_errors(app: FastAPI, app_settings: Settings = settings) -> None:
    """Register centralized application exception handlers on the FastAPI app."""

    @app.exception_handler(StarletteHTTPException)
    async def http_exception_handler(request: Request, exc: StarletteHTTPException) -> JSONResponse:
        request_id = getattr(request.state, "request_id", None)
        log_error(
            error_type="HTTPException",
            message=str(exc.detail),
            status_code=exc.status_code,
            request_id=request_id,
            app_settings=app_settings,
        )
        return JSONResponse(
            status_code=exc.status_code,
            content={
                "error": "HTTPException",
                "status_code": exc.status_code,
                "message": exc.detail,
                "request_id": request_id,
            },
            headers=exc.headers,
        )

    @app.exception_handler(RequestValidationError)
    async def validation_exception_handler(request: Request, exc: RequestValidationError) -> JSONResponse:
        request_id = getattr(request.state, "request_id", None)
        errors = exc.errors()
        log_error(
            error_type="RequestValidationError",
            message="Request validation failed",
            status_code=422,
            request_id=request_id,
            details=str(errors),
            app_settings=app_settings,
        )
        return JSONResponse(
            status_code=422,
            content={
                "error": "RequestValidationError",
                "status_code": 422,
                "message": "Validation failed for request parameters or body",
                "details": errors,
                "request_id": request_id,
            },
        )

    @app.exception_handler(Exception)
    async def generic_exception_handler(request: Request, exc: Exception) -> JSONResponse:
        request_id = getattr(request.state, "request_id", None)
        trace_details = traceback.format_exc() if app_settings.debug else None
        log_error(
            error_type="InternalServerError",
            message=str(exc),
            status_code=500,
            request_id=request_id,
            details=trace_details,
            app_settings=app_settings,
        )

        message = (
            f"Internal server error: {str(exc)}"
            if app_settings.debug
            else "An unexpected error occurred. Please contact support."
        )

        return JSONResponse(
            status_code=500,
            content={
                "error": "InternalServerError",
                "status_code": 500,
                "message": message,
                "request_id": request_id,
            },
        )
