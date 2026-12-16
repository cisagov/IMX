import logging

_logger = logging.getLogger("imx.console")
_HEALTH_PROBE_PATHS = frozenset({"/health/live", "/health/ready"})


def log_healthcheck(result: dict) -> None:
    """Log Healthcheck Result."""
    _logger.debug("N/A Healthcheck: LOGGER")
    _logger.info(
        f"{result}",
    )


def log_endpoint(
    method: str,
    path: str,
    status_code: int,
    duration_ms: float,
    client_ip: str | None = None,
    request_id: str | None = None,
) -> None:
    """Log incoming HTTP request execution details to the console."""
    extra = f"[{request_id}] " if request_id else ""
    ip = f"{client_ip} - " if client_ip else ""
    level = logging.DEBUG if path in _HEALTH_PROBE_PATHS and status_code < 400 else logging.INFO
    _logger.log(level, f"{extra}{ip}{method} {path} -> {status_code} ({duration_ms:.2f}ms)")


def log_forward(target: str, log: dict, request_id: str | None = None, username: str | None = None) -> None:
    """Log incoming HTTP request execution details to the console."""
    extra = f"[{request_id}] " if request_id else ""
    origin = f"{log.get('origin')} - " if log.get("origin") else ""
    method = f"{log.get('reqMethod')} - " if log.get("reqMethod") else ""
    status = f"{log.get('resStatus')} - " if log.get("resStatus") else ""
    duration_ms = f"{log.get('resTime')} - " if log.get("resTime") else ""
    _logger.info(f"{extra}{origin}{method} -> {status} ({duration_ms})")


def log_auth(
    auth_mode: str,
    status: str,
    user_sub: str | None = None,
    reason: str | None = None,
    request_id: str | None = None,
) -> None:
    """Log authentication attempts and outcomes to the console."""
    extra = f"[{request_id}] " if request_id else ""
    user = f"user='{user_sub}'" if user_sub else "anonymous"
    detail = f" - reason: {reason}" if reason else ""
    level = logging.INFO if status.lower() == "success" else logging.WARNING
    _logger.log(
        level,
        f"{extra}AUTH [{auth_mode}] -> {status.upper()} ({user}){detail}",
    )


def log_db(
    method: str,
    url: str,
    status_code: int,
    duration_ms: float,
    request_id: str | None = None,
    message: str | None = None,
) -> None:
    """Log outbound third-party API requests to the console."""
    extra = f"[{request_id}] " if request_id else ""
    _logger.info(f"{extra}OUTBOUND DB {method} {url} -> {status_code} ({duration_ms:.2f}ms)")
    if message:
        _logger.info(f"{extra}OUTBOUND DB MESSAGE -> {message}")


def log_api(
    method: str,
    url: str,
    status_code: int,
    duration_ms: float,
    request_id: str | None = None,
    message: str | None = None,
) -> None:
    """Log outbound third-party API requests to the console."""
    extra = f"[{request_id}] " if request_id else ""
    _logger.info(f"{extra}OUTBOUND API {method.capitalize()} {url} -> {status_code} ({duration_ms:.2f}ms)")
    if message:
        if status_code >= 500 or status_code == 0:
            _logger.error(f"{extra}OUTBOUND API MESSAGE -> {message}")
        elif status_code >= 400:
            _logger.warning(f"{extra}OUTBOUND API MESSAGE -> {message}")
        else:
            _logger.debug(f"{extra}OUTBOUND API MESSAGE -> {message}")


def log_smtp(
    url: str,
    status_code: int,
    duration_ms: float,
    request_id: str | None = None,
    message: str | None = None,
) -> None:
    """Log outbound SMTP requests to the console."""
    extra = f"[{request_id}] " if request_id else ""
    _logger.info(f"{extra}OUTBOUND SMTP {url} -> {status_code} ({duration_ms:.2f}ms)")
    if message:
        _logger.debug(f"{extra}OUTBOUND SMTP MESSAGE -> {message}")


def log_cron(
    job_name: str,
    status: str,
    duration_ms: float,
    details: str | None = None,
) -> None:
    """Log scheduled cron job execution details to the console."""
    level = logging.DEBUG if status.lower() == "success" else logging.ERROR
    extra = f" - {details}" if details else ""
    _logger.log(
        level,
        f"CRON [{job_name}] -> {status.upper()} in {duration_ms:.2f}ms{extra}",
    )


def log_error(
    error_type: str,
    message: str,
    status_code: int,
    request_id: str | None = None,
    details: str | None = None,
) -> None:
    """Log an application exception or error event to the console."""
    extra = f"[{request_id}] " if request_id else ""
    detail_str = f" | Details: {details}" if details else ""
    _logger.error(f"{extra}ERROR [{error_type}] -> HTTP {status_code}: {message}{detail_str}")


def log_info(
    type: str,
    message: str,
) -> None:
    """Log an application exception or error event to the console."""
    _logger.info(f"{type} -> {message}")


def log_debug(
    type: str,
    message: str,
) -> None:
    """Log an application exception or error event to the console."""
    _logger.debug(f"{type} -> {message}")
