import logging

_logger = logging.getLogger("imx.console")

from auth import auth_healthcheck
from db import db_healthcheck
from logger import log_healthcheck
from startup.env import Settings


async def start_healthchecks(email: bool, app_settings: Settings) -> None:
    _logger.debug("STARTING HEALTHCHECKS")
    result: dict = {"success": [], "n/a": [], "fail": []}

    # Database
    db_res = await db_healthcheck()
    result = _update_result(db_res, "db", result)

    # Auth Provider
    auth_res = await auth_healthcheck(app_settings)
    result = _update_result(auth_res, f"auth+{app_settings.auth_mode}", result)

    # Virus Total
    # A1
    # MISP
    # TAXII Servers

    # Logger last as it will test connection (if applicable) as well as log all the results
    log_healthcheck(app_settings, result)
    # SMTP


def _update_result(response: int, string: str, result: dict) -> dict:
    if response == 200:
        result["success"].append(string)
    elif response == 500:
        result["fail"].append(string)
    else:
        result["n/a"].append(string)

    return result
