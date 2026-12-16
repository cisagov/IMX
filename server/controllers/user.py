from typing import Any

from fastapi import HTTPException, Request

from api.keycloak import get_keycloak_users
from db import search_docs, update_doc
from startup.env import Settings, get_settings

_IMX_ROLES: tuple = ("imx-admin", "imx-user", "imx-relay")


def format_user_profile(user: dict[str, Any], settings: Settings | None = None) -> dict[str, Any]:
    """Process and format the authenticated user profile."""
    return {
        "username": user.get("username", user.get("preferred_username", "anonymous")),
        "roles": _get_roles(user, settings),
    }


def _get_roles(user: dict, settings: Settings | None = None) -> list:
    settings = settings or get_settings()
    match settings.oidc_provider:
        case "keycloak":
            return _get_keycloak_roles(user)
        case "cognito":
            return user.get("cognito:groups", [])
        case _:
            return user.get("roles", [])


def get_user_index(user: dict) -> str:
    return f"user-data-{user.get('username')}"


def _get_keycloak_roles(user: dict) -> list:
    roles: list = user.get("realm_access", {}).get("roles", [])
    filtered_roles: list = ["offline_access", "uma_authorization"]
    default_role_prefix: str = "default-roles-"

    return [role for role in roles if role not in filtered_roles and not role.startswith(default_role_prefix)]


async def get_users(req: Request, user: dict, settings: Settings | None = None) -> list:
    settings = settings or get_settings()
    group_list: list = _get_group_list(user.get("roles", []))
    if settings.oidc_provider == "keycloak":
        return await get_keycloak_users(req, group_list, settings)
    return []


def _get_group_list(roles: list) -> list:
    if "imx-admin" in roles:
        return ["all"]
    return [role for role in roles if role != "imx-user"]


async def get_group_usernames(req: Request, user: dict, group: str, settings: Settings | None = None) -> list:
    """Usernames in one of the caller's own groups, always including the caller."""
    settings = settings or get_settings()
    if group in _IMX_ROLES or group not in user.get("roles", []):
        raise HTTPException(status_code=403, detail="User is not in this group")

    users_info: list = await get_users(req, {"roles": [group]}, settings) if settings.auth_mode == "oidc" else []
    usernames: list = [user.get("username"), *(info.get("username") for info in users_info)]

    return list(dict.fromkeys(name for name in usernames if name))


async def get_selected_usernames(
    req: Request, user: dict, users: str, group: str | None, settings: Settings | None = None
) -> list:
    if group:
        return await get_group_usernames(req, user, group, settings)

    return users.split("+")


async def get_most_recent_manifest_query(user: dict) -> dict:
    index: str = f"user-data-{user.get('username')}"
    query_data: dict = {"feature.keyword": "manifest-query"}
    size: int = 1
    from_: int = 0
    sort_obj: dict = {"@created_timestamp": "desc"}

    return await search_docs(index, query_data, from_=from_, size=size, sort=sort_obj)


async def update_most_recent_manifest_query(now: str, most_recent: dict, user_subs: list, user: dict) -> dict:
    index: str = f"user-data-{user.get('username')}"
    hit: dict = most_recent["hits"]["hits"][0]
    doc: dict = hit["_source"]

    doc["last_updated"] = now
    doc["subs"] = user_subs

    return await update_doc(index, hit["_id"], doc)
