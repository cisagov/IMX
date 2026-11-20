import asyncio
from typing import Any

from logger import log_cron
from startup.env import Settings, settings

from .healthchecks import run_healthchecks, run_smtp
from .heartbeat import run_heartbeat


async def _heartbeat_worker(app_settings: Settings) -> None:
    """Run the heartbeat job in a periodic loop according to configured interval."""
    while True:
        try:
            await run_heartbeat(app_settings)
        except Exception as exc:
            log_cron("heartbeat", "failed", 0.0, str(exc), app_settings)
        await asyncio.sleep(app_settings.cron_heartbeat_interval)


async def _healthcheck_worker(app_settings: Settings) -> None:
    while app_settings.healthcheck_enabled:
        try:
            await run_healthchecks(app_settings)
        except Exception as exc:
            log_cron("healthcheck", "failed", 0.0, str(exc), app_settings)
        await asyncio.sleep(app_settings.cron_healthcheck_interval)


async def _smtp_worker(app_settings: Settings) -> None:
    while app_settings.healthcheck_enabled:
        try:
            await run_smtp(app_settings)
        except Exception as exc:
            log_cron("smtp_check", "failed", 0.0, str(exc), app_settings)
        await asyncio.sleep(86400)


def start_cron_tasks(app_settings: Settings = settings) -> list[asyncio.Task[Any]]:
    """Spawn background asyncio tasks for all enabled scheduled jobs."""
    if not app_settings.cron_enabled:
        return []

    return [
        asyncio.create_task(_heartbeat_worker(app_settings), name="cron_heartbeat"),
        asyncio.create_task(_healthcheck_worker(app_settings), name="cron_healthchecks"),
        asyncio.create_task(_smtp_worker(app_settings), name="cron_smtp_check"),
    ]


async def stop_cron_tasks(tasks: list[asyncio.Task[Any]]) -> None:
    """Gracefully cancel and await all running background cron tasks."""
    for task in tasks:
        task.cancel()
    if tasks:
        await asyncio.gather(*tasks, return_exceptions=True)
