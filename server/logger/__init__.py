"""Logging module providing a unified interface across different logger backends."""

from startup.env import Settings, settings

from . import none

_LOGGER_HANDLERS = {
    "none": none,
}


def _get_active_handler(app_settings: Settings = settings):
    return _LOGGER_HANDLERS.get(app_settings.logger, none)


def log_healthcheck(app_settings: Settings, result: dict):
    handler = _get_active_handler(app_settings)
    handler.log_healthcheck(result)


def log_endpoint(
    method: str,
    path: str,
    status_code: int,
    duration_ms: float,
    client_ip: str | None = None,
    request_id: str | None = None,
    app_settings: Settings = settings,
) -> None:
    """Log an incoming HTTP endpoint call using the active logging handler."""
    handler = _get_active_handler(app_settings)
    handler.log_endpoint(
        method=method,
        path=path,
        status_code=status_code,
        duration_ms=duration_ms,
        client_ip=client_ip,
        request_id=request_id,
    )


def log_forward(
    target: str,
    log: dict,
    request_id: str | None = None,
    username: str | None = None,
    app_settings: Settings = settings,
) -> None:
    """Log an incoming HTTP endpoint call using the active logging handler."""
    handler = _get_active_handler(app_settings)
    handler.log_forward(target=target, log=log, request_id=request_id, username=username)


def log_auth(
    auth_mode: str,
    status: str,
    user_sub: str | None = None,
    reason: str | None = None,
    request_id: str | None = None,
    app_settings: Settings = settings,
) -> None:
    """Log an authentication event using the active logging handler."""
    handler = _get_active_handler(app_settings)
    handler.log_auth(
        auth_mode=auth_mode,
        status=status,
        user_sub=user_sub,
        reason=reason,
        request_id=request_id,
    )


def log_db(
    method: str,
    url: str,
    status_code: int,
    duration_ms: float,
    request_id: str | None = None,
    message: str | None = None,
    app_settings: Settings = settings,
) -> None:
    """Log an outbound DB API call using the active logging handler."""
    handler = _get_active_handler(app_settings)
    handler.log_db(
        method=method,
        url=url,
        status_code=status_code,
        duration_ms=duration_ms,
        request_id=request_id,
        message=message,
    )


def log_api(
    method: str,
    url: str,
    status_code: int,
    duration_ms: float,
    request_id: str | None = None,
    message: str | None = None,
    app_settings: Settings = settings,
) -> None:
    """Log an outbound third-party API call using the active logging handler."""
    handler = _get_active_handler(app_settings)
    handler.log_api(
        method=method,
        url=url,
        status_code=status_code,
        duration_ms=duration_ms,
        request_id=request_id,
        message=message,
    )


def log_cron(
    job_name: str,
    status: str,
    duration_ms: float,
    details: str | None = None,
    app_settings: Settings = settings,
) -> None:
    """Log a scheduled cron job execution using the active logging handler."""
    handler = _get_active_handler(app_settings)
    handler.log_cron(
        job_name=job_name,
        status=status,
        duration_ms=duration_ms,
        details=details,
    )


def log_smtp(
    url: str,
    status_code: int,
    duration_ms: float,
    request_id: str | None = None,
    message: str | None = None,
    app_settings: Settings = settings,
) -> None:
    """Log an outbound SMTP call using the active logging handler."""
    handler = _get_active_handler(app_settings)
    handler.log_smtp(
        url=url,
        status_code=status_code,
        duration_ms=duration_ms,
        request_id=request_id,
        message=message,
    )


def log_error(
    error_type: str,
    message: str,
    status_code: int,
    request_id: str | None = None,
    details: str | None = None,
    app_settings: Settings = settings,
) -> None:
    """Log an application exception or error event using the active logging handler."""
    handler = _get_active_handler(app_settings)
    handler.log_error(
        error_type=error_type,
        message=message,
        status_code=status_code,
        request_id=request_id,
        details=details,
    )


def log_info(
    type: str,
    message: str,
    app_settings: Settings = settings,
) -> None:
    """Log an application exception or error event using the active logging handler."""
    handler = _get_active_handler(app_settings)
    handler.log_info(
        type=type,
        message=message,
    )


def log_debug(
    type: str,
    message: str,
    app_settings: Settings = settings,
) -> None:
    """Log an application exception or error event using the active logging handler."""
    handler = _get_active_handler(app_settings)
    handler.log_debug(
        type=type,
        message=message,
    )
