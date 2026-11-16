import logging
from typing import Any

from . import basic, none, oidc

_logger = logging.getLogger("imx.console")

from startup.env import Settings

_AUTH_HANDLERS = {"none": none, "basic": basic, "oidc": oidc}


def _get_active_handler(app_settings: Settings) -> Any:
    return _AUTH_HANDLERS.get(app_settings.auth_mode, none)


async def auth_healthcheck(app_settings: Settings) -> int:
    try:
        auth = _get_active_handler(app_settings)
        res = await auth.check(app_settings)

        if res == 200:
            _logger.debug("SUCCESS Healthcheck: AUTH")
        else:
            _logger.debug("N/A Healthcheck: AUTH")

        return res
    except:  # noqa: E722
        _logger.debug("FAIL Healthcheck: AUTH")
        return 500
