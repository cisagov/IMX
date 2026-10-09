from typing import Any

from fastapi import APIRouter, Depends

from controllers import health as health_controller
from startup.env import Settings, get_settings

router = APIRouter(prefix="/health", tags=["Health & Diagnostics"])


@router.get("/live")
def liveness() -> dict[str, Any]:
    """Kubernetes liveness probe: confirms the process is alive and responsive."""
    return health_controller.check_liveness()


@router.get("/ready")
def readiness(settings: Settings = Depends(get_settings)) -> dict[str, Any]:
    """Kubernetes readiness probe: confirms the application is ready to accept traffic."""
    return health_controller.check_readiness(settings)
