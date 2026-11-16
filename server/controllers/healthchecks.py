import logging

_logger = logging.getLogger("imx.console")

from api.analyst1 import a1_healthcheck
from api.misp import misp_healthcheck
from api.virus_total import vt_healthcheck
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
    if _run_vt(app_settings):
        vt_res = await a1_healthcheck(app_settings)
        result = _update_result(vt_res, "vt", result)

    # A1
    if _run_a1(app_settings):
        vt_res = await vt_healthcheck(app_settings)
        result = _update_result(vt_res, "vt", result)

    # MISP
    if _run_misp(app_settings):
        misp_res = await misp_healthcheck(app_settings)
        result = _update_result(misp_res, "misp", result)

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


def _run_a1(app_settings: Settings) -> bool:
    if not app_settings.a1_enabled:
        return False

    if not app_settings.a1_url or not app_settings.a1_user or app_settings.a1_pass.get_secret_value().strip():
        return False

    return True


def _run_vt(app_settings: Settings) -> bool:
    if not app_settings.vt_enabled:
        return False

    if not app_settings.vt_url or app_settings.vt_key.get_secret_value().strip():
        return False

    return True


def _run_misp(app_settings: Settings) -> bool:
    if not app_settings.misp_enabled:
        return False

    if not app_settings.misp_url or app_settings.misp_key.get_secret_value().strip():
        return False

    return True
