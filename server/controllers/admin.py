"""Admin operations behind the `/admin` endpoints.

Most functions here pass straight through to the matching call in `api.admin`, on the TAXII server the endpoint
selected; that module says what each call does. The exceptions are the SSO functions, which act on the OIDC provider and
only support Keycloak.
"""

from typing import Any

from fastapi import HTTPException, Request

from api.admin import (
    api_roots,
    client_jobs,
    collections,
    create_api_root,
    create_api_root_alias,
    create_client_job,
    create_client_job_snapshot,
    create_collection,
    create_group,
    create_lenient,
    create_pkcs12_user,
    create_user,
    cui,
    delete_api_root,
    delete_client_job,
    delete_collection,
    delete_group,
    delete_role,
    delete_user,
    fragments,
    groups,
    lenients,
    role,
    roles,
    update_api_root_rw,
    update_collection,
    users,
)
from api.keycloak import create_keycloak_role, delete_keycloak_role, get_keycloak_roles, get_keycloak_users
from startup.env import Settings


async def get_api_roots(conf: dict, req: Request) -> list:
    api_roots_res: list = await api_roots(conf, req)
    return api_roots_res


async def update_root_alias(conf: dict, req: Request, fragment: str, payload: dict) -> dict:
    api_roots_res: dict = await create_api_root_alias(conf, req, fragment, payload)
    return api_roots_res


async def get_collections(conf: dict, req: Request) -> list:
    collections_res: list = await collections(conf, req)
    return collections_res


async def get_cui(conf: dict, req: Request, fragment: str, collection: str, token: str) -> dict:
    cui_res: dict = await cui(conf, req, fragment, collection, token)
    return cui_res


async def get_fragments(conf: dict, req: Request, fragment: str) -> dict:
    fragments_res: dict = await fragments(conf, req, fragment)
    return fragments_res


async def get_groups(conf: dict, req: Request) -> list:
    groups_res: list = await groups(conf, req)
    return groups_res


async def get_lenients(conf: dict, req: Request, fragment: str, collection: str | None = None) -> dict:
    lenients_res: dict = await lenients(conf, req, fragment, collection)
    return lenients_res


async def post_lenient(conf: dict, req: Request, fragment: str, collection: str, payload: list) -> dict:
    lenients_res: dict = await create_lenient(conf, req, fragment, collection, payload)
    return lenients_res


async def get_role(conf: dict, req: Request, name: str) -> dict:
    role_res: dict = await role(conf, req, name)
    return role_res


async def get_roles(conf: dict, req: Request) -> list:
    role_res: list = await roles(conf, req)
    return role_res


async def get_taxii_users(conf: dict, req: Request) -> list:
    users_res: list = await users(conf, req)
    return users_res


async def get_sso_users(req: Request, settings: Settings) -> list:
    """Every user known to the OIDC provider."""
    users_res: list = await get_keycloak_users(req, ["all"], settings)
    return users_res


def _uses_keycloak(settings: Settings) -> bool:
    """Whether users sign in through Keycloak, the only OIDC provider whose roles IMX can manage."""
    return settings.auth_mode == "oidc" and settings.oidc_provider == "keycloak"


def _is_keycloak_built_in_role(role: str) -> bool:
    """Whether a realm role is one Keycloak creates for itself."""
    return role in ("offline_access", "uma_authorization") or role.startswith("default-roles-")


def _is_protected_sso_role(role: str, settings: Settings) -> bool:
    """Realm roles that must survive: the one that grants IMX admin access, and Keycloak's own."""
    return _is_keycloak_built_in_role(role) or role == settings.admin_role


async def get_sso_roles(req: Request, settings: Settings) -> list[str]:
    """Realm roles from the OIDC provider, without the ones Keycloak creates for itself."""
    if not _uses_keycloak(settings):
        return []

    roles: list[str] = await get_keycloak_roles(req, settings)
    return [role for role in roles if not _is_keycloak_built_in_role(role)]


async def post_sso_role(req: Request, role: str, settings: Settings) -> dict:
    """Mirror a role into the OIDC provider as a realm role. Only Keycloak is supported."""
    if not _uses_keycloak(settings):
        return {"role": role, "provider": None, "created": False}

    created: bool = await create_keycloak_role(req, role, settings)
    return {"role": role, "provider": "keycloak", "created": created}


async def remove_sso_role(req: Request, role: str, settings: Settings) -> dict:
    """Delete a role's realm role from the OIDC provider, which also takes it away from its users."""
    if not _uses_keycloak(settings):
        return {"role": role, "provider": None, "deleted": False}
    if _is_protected_sso_role(role, settings):
        raise HTTPException(
            status_code=409,
            detail=f"Role '{role}' is required for sign-in or admin access and was kept in the OIDC provider.",
        )

    deleted: bool = await delete_keycloak_role(req, role, settings)
    return {"role": role, "provider": "keycloak", "deleted": deleted}


async def post_root(conf: dict, req: Request, payload: dict, create: bool) -> dict:
    root_res: dict = await create_api_root(conf, req, payload, create)
    return root_res


async def change_root_rw(conf: dict, req: Request, payload: dict, fragment: str) -> dict:
    root_res: dict = await update_api_root_rw(conf, req, fragment, payload)
    return root_res


async def post_collection(conf: dict, req: Request, payload: dict, create: bool) -> dict:
    collection_res: dict = await create_collection(conf, req, payload, create)
    return collection_res


async def post_group(conf: dict, req: Request, payload: dict) -> dict:
    collection_res: dict = await create_group(conf, req, payload)
    return collection_res


async def post_pkcs12_user(conf: dict, req: Request, payload: dict) -> dict:
    user_res: dict = await create_pkcs12_user(conf, req, payload)
    return user_res


async def post_user(conf: dict, req: Request, payload: dict, create: bool) -> dict:
    user_res: dict = await create_user(conf, req, payload, create)
    return user_res


async def change_collection(
    conf: dict, req: Request, payload: str | dict | list | bool, type: str, collection: str
) -> dict:
    collection_res: dict = await update_collection(conf, req, payload, type, collection)
    return collection_res


async def remove_api_root(conf: dict, req: Request, fragment: str) -> dict:
    root_res: dict = await delete_api_root(conf, req, fragment)
    return root_res


async def remove_collection(conf: dict, req: Request, id: str) -> dict:
    coll_res: dict = await delete_collection(conf, req, id)
    return coll_res


async def remove_group(conf: dict, req: Request, group: str) -> dict | None:
    group_res: dict | None = await delete_group(conf, req, group)
    return group_res


async def remove_user(conf: dict, req: Request, user: str) -> dict:
    user_res: dict = await delete_user(conf, req, user)
    return user_res


async def remove_role(conf: dict, req: Request, role: str) -> dict | None:
    role_res: dict | None = await delete_role(conf, req, role)
    return role_res


async def get_client_jobs(conf: dict, req: Request) -> list:
    jobs_res: list = await client_jobs(conf, req)
    return jobs_res


async def post_client_job(conf: dict, req: Request, payload: dict) -> Any:
    job_res: Any = await create_client_job(conf, req, payload)
    return job_res


async def post_client_job_snapshot(conf: dict, req: Request, job: str, payload: dict) -> Any:
    snapshot_res: Any = await create_client_job_snapshot(conf, req, job, payload)
    return snapshot_res


async def remove_client_job(conf: dict, req: Request, job: str) -> Any:
    job_res: Any = await delete_client_job(conf, req, job)
    return job_res
