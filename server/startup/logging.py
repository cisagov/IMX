import logging
import sys
import time
import uuid
from collections.abc import Callable

from fastapi import FastAPI, Request, Response
from starlette.middleware.base import BaseHTTPMiddleware
from starlette.types import ASGIApp

from logger import log_endpoint
from startup.env import Settings, settings

_HEALTH_PROBE_PATHS = frozenset({"/health/live", "/health/ready"})


class _HealthProbeAccessFilter(logging.Filter):
    """Demote successful Kubernetes health probe access logs to DEBUG."""

    def __init__(self, log_level: int):
        super().__init__()
        self._log_level = log_level

    def filter(self, record: logging.LogRecord) -> bool:
        if (
            isinstance(record.args, tuple)
            and len(record.args) >= 5
            and isinstance(record.args[2], str)
            and record.args[2].split("?", 1)[0] in _HEALTH_PROBE_PATHS
            and isinstance(record.args[4], int)
            and record.args[4] < 400
        ):
            record.levelno = logging.DEBUG
            record.levelname = logging.getLevelName(logging.DEBUG)
            return self._log_level <= logging.DEBUG
        return True


class _DemoteInfoToDebugFilter(logging.Filter):
    """Demote INFO records to DEBUG so they only appear when LOG_LEVEL=DEBUG."""

    def __init__(self, log_level: int):
        super().__init__()
        self._log_level = log_level

    def filter(self, record: logging.LogRecord) -> bool:
        if record.levelno == logging.INFO:
            record.levelno = logging.DEBUG
            record.levelname = logging.getLevelName(logging.DEBUG)
            return self._log_level <= logging.DEBUG
        return True


def _configure_logger(app_settings: Settings = settings) -> None:
    """Configure base console logging format and log levels based on environment settings."""
    log_format = "%(asctime)s [%(levelname)s] %(name)s: %(message)s"
    log_level = getattr(logging, app_settings.log_level.upper(), logging.INFO)
    logging.basicConfig(
        level=log_level,
        format=log_format,
        handlers=[logging.StreamHandler(sys.stdout)],
        force=True,
    )
    logging.getLogger("skeleton").setLevel(log_level)

    access_logger = logging.getLogger("uvicorn.access")
    access_logger.filters = [f for f in access_logger.filters if not isinstance(f, _HealthProbeAccessFilter)]
    access_logger.addFilter(_HealthProbeAccessFilter(log_level))

    httpx_logger = logging.getLogger("httpx")
    httpx_logger.filters = [f for f in httpx_logger.filters if not isinstance(f, _DemoteInfoToDebugFilter)]
    httpx_logger.addFilter(_DemoteInfoToDebugFilter(log_level))


class _LoggingMiddleware(BaseHTTPMiddleware):
    """Middleware for tracking request latency, request IDs, and logging endpoint metrics."""

    def __init__(self, app: ASGIApp, app_settings: Settings = settings):
        super().__init__(app)
        self._settings = app_settings

    async def dispatch(self, request: Request, call_next: Callable) -> Response:
        # Extract incoming X-Request-ID or generate a new correlation ID
        request_id = request.headers.get("X-Request-ID") or str(uuid.uuid4())
        request.state.request_id = request_id

        start_time = time.perf_counter()

        try:
            response = await call_next(request)
        except Exception:
            duration_ms = (time.perf_counter() - start_time) * 1000
            log_endpoint(
                method=request.method,
                path=request.url.path,
                status_code=500,
                duration_ms=duration_ms,
                client_ip=request.client.host if request.client else None,
                request_id=request_id,
                app_settings=self._settings,
            )
            raise

        duration_ms = (time.perf_counter() - start_time) * 1000

        # Inject X-Request-ID into outgoing response headers
        response.headers["X-Request-ID"] = request_id

        # Log endpoint outcome
        log_endpoint(
            method=request.method,
            path=request.url.path,
            status_code=response.status_code,
            duration_ms=duration_ms,
            client_ip=request.client.host if request.client else None,
            request_id=request_id,
            app_settings=self._settings,
        )

        return response


def setup_logging(app: FastAPI, app_settings: Settings = settings) -> None:
    """Initialize logging configuration and register request logging middleware."""
    _configure_logger(app_settings)
    app.add_middleware(_LoggingMiddleware, app_settings=app_settings)
