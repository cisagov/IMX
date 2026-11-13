from db import db_healthcheck
from startup.env import Settings


async def start_healthchecks(email: bool, app_settings: Settings) -> None:
    print("STARTING HEALTHCHECKS")
    # Database

    db_res = await db_healthcheck()

    # Logger
    # OIDC Provider
    # Virus Total
    # A1
    # MISP
    # TAXII Servers
