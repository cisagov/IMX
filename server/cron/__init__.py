import asyncio
from typing import Any

from logger import log_cron
from startup.env import Settings, settings

from .heartbeat import run_heartbeat


async def _heartbeat_worker(app_settings: Settings) -> None:
    """Run the heartbeat job in a periodic loop according to configured interval."""
    while True:
        try:
            await run_heartbeat(app_settings)
        except Exception as exc:
            log_cron("heartbeat", "failed", 0.0, str(exc), app_settings)
        await asyncio.sleep(app_settings.cron_heartbeat_interval)


def start_cron_tasks(app_settings: Settings = settings) -> list[asyncio.Task[Any]]:
    """Spawn background asyncio tasks for all enabled scheduled jobs."""
    if not app_settings.cron_enabled:
        return []

    return [
        asyncio.create_task(_heartbeat_worker(app_settings), name="cron_heartbeat"),
    ]


async def stop_cron_tasks(tasks: list[asyncio.Task[Any]]) -> None:
    """Gracefully cancel and await all running background cron tasks."""
    for task in tasks:
        task.cancel()
    if tasks:
        await asyncio.gather(*tasks, return_exceptions=True)
