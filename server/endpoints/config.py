from fastapi import APIRouter, Depends, Request
from pydantic import BaseModel, Field

from controllers.config import get_public_config
from startup.env import Settings, get_settings

router = APIRouter(prefix="/config", tags=["configuration"])


class FrontendConfigResponse(BaseModel):
    app_name: str = Field(description="Name of the application")
    app_env: str = Field(description="Current deployment environment (dev, staging, prod, test)")
    auth_mode: str = Field(description="Active authentication mode (none, basic, oidc)")
    decider: dict = Field(description="Configuration for CISAgov Decider")
    default_identity: dict = Field(description="Default identity for IMX")
    last_access: str = Field(description="Last time user accessed IMX")
    max_text_upload_size: int = Field(description="Maximum text file upload size in bytes")
    max_upload_size: int = Field(description="Maximum PDF/Office/RTF document upload size in bytes")
    oidc_provider: str = Field(description="oidc provider")
    oidc_issuer: str = Field(description="URL of oidc issuer")
    tlp_config: dict = Field(description="Default TLP Configuration for IMX Client")
    taxii_servers: list = Field(description="Dict of configured TAXII Servers")
    user: dict = Field(description="Current user. removes dup call on startup")
    user_list: list = Field(description="Init list of users. All users if admin, users on same team if not")
    guidedUiConfig: dict = Field(description="Guided workflow configuration")


@router.get(
    "",
    response_model=FrontendConfigResponse,
    summary="Get public application configuration for frontend bootstrapping",
)
async def get_frontend_config(req: Request, settings: Settings = Depends(get_settings)) -> FrontendConfigResponse:
    config_data: dict = await get_public_config(req, settings)
    return FrontendConfigResponse(**config_data)
