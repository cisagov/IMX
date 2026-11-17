import logging

from api.analyst1 import a1_healthcheck
from api.misp import misp_healthcheck
from api.smtp import send_email
from api.taxii import taxii_healthcheck
from api.virus_total import vt_healthcheck
from auth import auth_healthcheck
from db import db_healthcheck
from logger import log_healthcheck
from startup.env import Settings

_logger = logging.getLogger("imx.console")


async def start_healthchecks(startup: bool, app_settings: Settings) -> None:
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
        vt_res = await vt_healthcheck(app_settings)
        result = _update_result(vt_res, "vt", result)

    # A1
    if _run_a1(app_settings):
        vt_res = await a1_healthcheck(app_settings)
        result = _update_result(vt_res, "vt", result)

    # MISP
    if _run_misp(app_settings):
        misp_res = await misp_healthcheck(app_settings)
        result = _update_result(misp_res, "misp", result)

    # TAXII Servers
    result = await test_taxii_servers(app_settings, result)

    # Logger last as it will test connection (if applicable) as well as log all the results
    log_healthcheck(app_settings, result)

    # SMTP
    if _run_smtp_check(app_settings, startup):
        await send_email(
            str(app_settings.healthcheck_to),
            "IMX Startup SMTP Check",
            "If you are reading IMX has been redeployed, restarted, or added a pod. SMTP test is successful",
        )

    if _run_smtp_on_fail(app_settings, result, startup):
        print("run smtp on fail")


async def test_taxii_servers(app_settings: Settings, result: dict) -> dict:
    taxii_servers: list = app_settings.config.get("taxii_servers", [])

    for key in taxii_servers:
        curr_config: dict = taxii_servers[key]
        taxii_res: int = await taxii_healthcheck(curr_config)
        result = _update_result(taxii_res, f"taxii+{key}", result)

    return result


def _update_result(response: int, string: str, result: dict) -> dict:
    if response == 200:
        result["success"].append(string)
    elif response == 500:
        result["fail"].append(string)
    else:
        result["n/a"].append(string)

    return result


def _run_smtp_check(app_settings: Settings, startup: bool) -> bool:
    if not startup or not _run_smtp(app_settings):
        return False

    return True


def _run_smtp_on_fail(app_settings: Settings, result: dict[str, list[str]], startup: bool) -> bool:
    if startup or len(result.get("fail", [])) > 0 or not _run_smtp(app_settings):
        return False

    return True


def _run_smtp(app_settings: Settings) -> bool:
    if (
        not app_settings.smtp_host
        or not app_settings.smtp_from
        or not app_settings.healthcheck_email
        or not app_settings.healthcheck_to
    ):
        return False

    return True


def _run_a1(app_settings: Settings) -> bool:
    if not app_settings.a1_enabled:
        return False

    if not app_settings.a1_url or not app_settings.a1_user or app_settings.a1_pass.get_secret_value().strip():
        return False

    return True


def _run_vt(app_settings: Settings) -> bool:
    if not app_settings.vt_enabled:
        return False

    if not app_settings.vt_url or not app_settings.vt_key.get_secret_value().strip():
        return False

    return True


def _run_misp(app_settings: Settings) -> bool:
    if not app_settings.misp_enabled:
        return False

    if not app_settings.misp_url or app_settings.misp_key.get_secret_value().strip():
        return False

    return True
