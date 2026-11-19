from typing import Any

from fastapi import FastAPI

from cron import start_cron_tasks
from startup.env import settings


def start_cron(app: FastAPI) -> Any:
    """Manage FastAPI lifespan: start background cron jobs on startup and cancel on shutdown."""
    app_settings = getattr(app.state, "settings", None) or settings

    tasks = start_cron_tasks(app_settings)
    return tasks
