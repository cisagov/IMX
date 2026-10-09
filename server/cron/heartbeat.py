import time

from logger import log_cron
from startup.env import Settings

# Record process start time to compute uptime
_PROCESS_START_TIME = time.time()


async def run_heartbeat(app_settings: Settings) -> None:
    """Execute the heartbeat diagnostic cron job."""
    start = time.perf_counter()
    try:
        uptime_seconds = int(time.time() - _PROCESS_START_TIME)
        duration_ms = (time.perf_counter() - start) * 1000
        log_cron(
            job_name="heartbeat",
            status="success",
            duration_ms=duration_ms,
            details=f"Uptime: {uptime_seconds}s | Environment: {app_settings.app_env}",
            app_settings=app_settings,
        )
    except Exception as exc:
        duration_ms = (time.perf_counter() - start) * 1000
        log_cron(
            job_name="heartbeat",
            status="failed",
            duration_ms=duration_ms,
            details=str(exc),
            app_settings=app_settings,
        )
