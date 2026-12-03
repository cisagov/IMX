from datetime import datetime
from typing import Any

from fastapi import HTTPException, Request

from controllers.user import format_user_profile, get_users
from db import post_doc, search_docs, update_doc
from logger import log_error
from startup.auth import get_current_user
from startup.env import Settings, settings


async def get_public_config(req: Request, app_settings: Settings) -> dict[str, Any]:
    """Build safe runtime configuration for frontend applications."""
    user = format_user_profile(get_current_user(req), app_settings)

    default_user_list = [user.get("username")]
    user_list = default_user_list
    if app_settings.auth_mode == "oidc":
        try:
            resolved = await _get_usernames(req, user, app_settings)
            user_list = resolved or default_user_list
        except HTTPException as exc:
            log_error(
                error_type="KeycloakUserLookupError",
                message="Failed to fetch team users for config bootstrap; falling back to current user",
                status_code=exc.status_code,
                request_id=getattr(req.state, "request_id", None),
                details=str(exc.detail),
                app_settings=app_settings,
            )

    return {
        "app_name": app_settings.app_name,
        "app_env": app_settings.app_env,
        "auth_mode": app_settings.auth_mode,
        "decider": app_settings.config.get("decider", {}),
        "default_identity": app_settings.config.get("default_identity", {}),
        "last_access": await get_and_update_last_access(str(user.get("username"))),
        "max_text_upload_size": app_settings.max_text_upload_size,
        "max_upload_size": app_settings.max_upload_size,
        "oidc_provider": app_settings.oidc_provider,
        "oidc_issuer": app_settings.oidc_issuer,
        "tlp_config": app_settings.config.get("tlp_config", {}),
        "taxii_servers": list(app_settings.config.get("taxii_servers", [])),
        "user": user,
        "user_list": user_list,
        "guidedUiConfig": app_settings.config.get("guidedUiConfig", {}),
    }


async def get_and_update_last_access(user: str) -> str:
    index: str = f"user-data-{user}"
    query_data: dict = {"feature.keyword": "last-access"}
    now: str = datetime.now().isoformat()

    get_res: dict = await search_docs(index, query_data, 0, 1, {}, True)
    if get_res is None:
        doc: dict = {"feature": "last-access", "@created_timestamp": now, "value": now}
        await post_doc(index, doc)

        return "N/A"

    doc: dict = get_res.get("hits", {}).get("hits", [])[0].get("_source", {})
    doc_id: str = get_res.get("hits", {}).get("hits", [])[0].get("_id", "")
    result: str = get_res.get("hits", {}).get("hits", [])[0].get("_source", {}).get("value", "")

    doc["value"] = now
    await update_doc(index, doc_id, doc)

    return result


def get_taxii_conf(app_settings: Settings, key: str) -> dict:
    taxii_servers: dict = app_settings.config.get("taxii_servers", {})
    curr = taxii_servers.get(key)
    if not isinstance(curr, dict):
        raise HTTPException(status_code=404, detail="TAXII server is not configured")
    return curr


async def _get_usernames(req: Request, user: dict, app_settings: Settings) -> list:
    users_info: list = await get_users(req, user, app_settings)
    return list(dict.fromkeys(info.get("username") for info in users_info if info.get("username")))


def get_taxii_name_by_url(url: str) -> str:
    taxii_servers = settings.config.get("taxii_servers", {})
    for name in taxii_servers:
        if taxii_servers[name].get("url") == url or taxii_servers[name].get("url") in url:
            return name

    return url
