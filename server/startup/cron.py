from collections.abc import AsyncGenerator
from contextlib import asynccontextmanager
from typing import Any

from fastapi import FastAPI

from cron import start_cron_tasks, stop_cron_tasks
from startup.env import settings


@asynccontextmanager
async def lifespan(app: FastAPI) -> AsyncGenerator[dict[str, Any]]:
    """Manage FastAPI lifespan: start background cron jobs on startup and cancel on shutdown."""
    app_settings = getattr(app.state, "settings", None) or settings
    tasks = start_cron_tasks(app_settings)
    try:
        yield {"cron_tasks": tasks}
    finally:
        await stop_cron_tasks(tasks)
