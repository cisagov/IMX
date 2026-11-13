from collections.abc import AsyncGenerator
from contextlib import asynccontextmanager
from typing import Any

from fastapi import FastAPI

from cron import stop_cron_tasks
from startup.auth import setup_auth
from startup.cors import setup_cors
from startup.cron import start_cron
from startup.endpoints import setup_endpoints
from startup.env import Settings, get_settings
from startup.errors import setup_errors
from startup.healthchecks import setup_healthchecks
from startup.limits import setup_limits
from startup.logging import setup_logging


@asynccontextmanager
async def lifespan(app: FastAPI) -> AsyncGenerator[dict[str, Any]]:
    await setup_healthchecks(get_settings())
    cron_tasks = start_cron(app)

    try:
        yield {"cron_tasks": cron_tasks}
    finally:
        await stop_cron_tasks(cron_tasks)


def create_app(app_settings: Settings | None = None) -> FastAPI:
    """Application factory for configuring FastAPI instances."""
    cfg = app_settings or get_settings()
    app = FastAPI(
        title=cfg.app_name,
        debug=cfg.debug,
        lifespan=lifespan,
    )
    app.state.settings = cfg
    if app_settings:
        app.dependency_overrides[get_settings] = lambda: app_settings

    setup_errors(app, app_settings=cfg)
    setup_auth(app, app_settings=cfg)
    setup_limits(app, app_settings=cfg)
    setup_logging(app, app_settings=cfg)
    setup_cors(app, app_settings=cfg)
    setup_endpoints(app)

    if cfg.config_file_loaded:
        import logging

        logging.getLogger("skeleton").info("Loaded configuration from %s", cfg.config_file_loaded)

    return app


app = create_app()
