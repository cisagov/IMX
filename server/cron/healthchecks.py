import time

from api.smtp import send_email
from controllers.healthchecks import start_healthchecks
from logger import log_cron


async def run_healthchecks(app_settings):
    start = time.perf_counter()
    try:
        await start_healthchecks(False, app_settings)
        duration_ms = (time.perf_counter() - start) * 1000
        log_cron(
            job_name="healthcheck",
            status="success",
            duration_ms=duration_ms,
            app_settings=app_settings,
        )
    except Exception as exc:
        duration_ms = (time.perf_counter() - start) * 1000
        log_cron(
            job_name="healthcheck",
            status="failed",
            duration_ms=duration_ms,
            details=str(exc),
            app_settings=app_settings,
        )


async def run_smtp(app_settings):
    start = time.perf_counter()
    try:
        await send_email(
            str(app_settings.healthcheck_to),
            "IMX Daily SMTP Healthcheck",
            "This is IMX's SMTP healthcheck. If you are reading this the test was successful",
        )
        duration_ms = (time.perf_counter() - start) * 1000
        log_cron(
            job_name="smtp_check",
            status="success",
            duration_ms=duration_ms,
            app_settings=app_settings,
        )
    except Exception as exc:
        duration_ms = (time.perf_counter() - start) * 1000
        log_cron(
            job_name="smtp_check",
            status="failed",
            duration_ms=duration_ms,
            details=str(exc),
            app_settings=app_settings,
        )
