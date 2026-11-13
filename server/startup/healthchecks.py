from controllers.healthchecks import start_healthchecks
from startup.env import Settings


async def setup_healthchecks(app_settings: Settings) -> None:
    if app_settings.healthcheck_enabled:
        await start_healthchecks(False, app_settings)
    else:
        print("HEALTHCHECKS DISABLED - To enable update ENV vars")
