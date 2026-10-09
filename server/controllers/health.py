import time
from typing import Any

from startup.env import Settings

_START_TIME = time.time()


def check_liveness() -> dict[str, Any]:
    """Evaluate process liveness for Kubernetes / health monitors."""
    return {
        "status": "alive",
        "uptime_seconds": int(time.time() - _START_TIME),
    }


def check_readiness(app_settings: Settings) -> dict[str, Any]:
    """Evaluate application readiness to receive traffic."""
    return {
        "status": "ready",
        "app_name": app_settings.app_name,
        "environment": app_settings.app_env,
    }
