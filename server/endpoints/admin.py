"""Endpoints under `/admin`, used by the admin pages.

A `target` parameter names the TAXII server to act on: a key of `taxii_servers` in the configuration file. Endpoints
without one act on the OIDC provider. Each endpoint returns what its controller returns, without a wrapper.
"""

from typing import Any

from fastapi import APIRouter, Depends, Request
from pydantic import BaseModel, Field

from controllers.admin import (
    change_collection,
    change_root_rw,
    get_api_roots,
    get_client_jobs,
    get_collections,
    get_cui,
    get_fragments,
    get_groups,
    get_lenients,
    get_role,
    get_roles,
    get_sso_roles,
    get_sso_users,
    get_taxii_users,
    post_client_job,
    post_client_job_snapshot,
    post_collection,
    post_group,
    post_lenient,
    post_pkcs12_user,
    post_root,
    post_sso_role,
    post_user,
    remove_api_root,
    remove_client_job,
    remove_collection,
    remove_group,
    remove_role,
    remove_sso_role,
    remove_user,
    update_root_alias,
)
from controllers.config import get_taxii_conf
from startup.env import Settings, get_settings

router = APIRouter(prefix="/admin", tags=["admin"])


class AdminParams(BaseModel):
    target: str


@router.get("/api-roots")
async def roots(req: Request, params: AdminParams = Depends(), settings: Settings = Depends(get_settings)) -> list:
    """List the TAXII server's API roots, with the roles that may read and write their collections."""
    taxii_conf: dict = get_taxii_conf(settings, params.target)
    return await get_api_roots(taxii_conf, req)


@router.get("/collections")
async def collections(
    req: Request, params: AdminParams = Depends(), settings: Settings = Depends(get_settings)
) -> list:
    """List every collection on the TAXII server."""
    taxii_conf: dict = get_taxii_conf(settings, params.target)
    return await get_collections(taxii_conf, req)


class CollectionsParams(BaseModel):
    target: str
    fragment: str


@router.get("/collection")
async def fragments(
    req: Request, params: CollectionsParams = Depends(), settings: Settings = Depends(get_settings)
) -> dict:
    """List the collections assigned to one API root."""
    taxii_conf: dict = get_taxii_conf(settings, params.target)
    return await get_fragments(taxii_conf, req, params.fragment)


class CuiParams(BaseModel):
    target: str
    fragment: str
    collection: str
    token: str


@router.get("/cui")
async def cui(req: Request, params: CuiParams = Depends(), settings: Settings = Depends(get_settings)) -> dict:
    """One page of the marking definitions in a collection."""
    taxii_conf: dict = get_taxii_conf(settings, params.target)
    return await get_cui(taxii_conf, req, params.fragment, params.collection, params.token)


class GroupsParams(BaseModel):
    target: str


@router.get("/groups")
async def groups(req: Request, params: GroupsParams = Depends(), settings: Settings = Depends(get_settings)) -> list:
    """List the TAXII server's marking groups."""
    taxii_conf: dict = get_taxii_conf(settings, params.target)
    return await get_groups(taxii_conf, req)


class LenientsParams(BaseModel):
    target: str
    fragment: str
    collection: str | None = None


@router.get("/lenients")
async def lenients(
    req: Request, params: LenientsParams = Depends(), settings: Settings = Depends(get_settings)
) -> list | dict:
    """The validation checks relaxed on ingest for an API root, or for one of its collections."""
    taxii_conf: dict = get_taxii_conf(settings, params.target)
    return await get_lenients(taxii_conf, req, params.fragment, params.collection)


class RoleParams(BaseModel):
    target: str
    role: str


@router.get("/role")
async def role(req: Request, params: RoleParams = Depends(), settings: Settings = Depends(get_settings)) -> dict:
    """Where a role is used: its API roots, collections and users."""
    taxii_conf: dict = get_taxii_conf(settings, params.target)
    return await get_role(taxii_conf, req, params.role)


class RolesParams(BaseModel):
    target: str


@router.get("/roles")
async def roles(req: Request, params: RolesParams = Depends(), settings: Settings = Depends(get_settings)) -> list:
    """List the roles in use on the TAXII server."""
    taxii_conf: dict = get_taxii_conf(settings, params.target)
    return await get_roles(taxii_conf, req)


class UsersParams(BaseModel):
    target: str


@router.get("/users")
async def users(req: Request, params: UsersParams = Depends(), settings: Settings = Depends(get_settings)) -> list:
    """List the TAXII server's users."""
    taxii_conf: dict = get_taxii_conf(settings, params.target)
    return await get_taxii_users(taxii_conf, req)


@router.get("/sso-users")
async def sso_users(req: Request, settings: Settings = Depends(get_settings)) -> list:
    """List the OIDC provider's users."""
    return await get_sso_users(req, settings)


@router.get("/sso-roles")
async def sso_roles(req: Request, settings: Settings = Depends(get_settings)) -> list[str]:
    """List the OIDC provider's realm roles. The list is empty unless the provider is Keycloak."""
    return await get_sso_roles(req, settings)


class SsoRolePayload(BaseModel):
    role: str = Field(min_length=1)


@router.post("/sso-role")
async def create_sso_role(req: Request, payload: SsoRolePayload, settings: Settings = Depends(get_settings)) -> dict:
    """Add a role to the OIDC provider as a realm role. Nothing is created unless the provider is Keycloak."""
    return await post_sso_role(req, payload.role, settings)


class SsoRoleParams(BaseModel):
    role: str = Field(min_length=1)


@router.delete("/sso-role")
async def delete_sso_role(
    req: Request, params: SsoRoleParams = Depends(), settings: Settings = Depends(get_settings)
) -> dict:
    """Delete a role's realm role from the OIDC provider. Answers 409 for a role that sign-in or admin access depends
    on.
    """
    return await remove_sso_role(req, params.role, settings)


class LenientsPayload(BaseModel):
    target: str
    fragment: str
    validations: list
    collection: str


@router.post("/lenients")
async def create_lenients(req: Request, payload: LenientsPayload, settings: Settings = Depends(get_settings)) -> dict:
    """Set the validation checks relaxed on ingest for an API root, or for one of its collections."""
    taxii_conf: dict = get_taxii_conf(settings, payload.target)
    return await post_lenient(taxii_conf, req, payload.fragment, payload.collection, payload.validations)


class PKCS12Payload(BaseModel):
    target: str
    payload: dict


@router.post("/pkcs12")
async def create_pkcs12_user(req: Request, payload: PKCS12Payload, settings: Settings = Depends(get_settings)) -> dict:
    """Create a TAXII user from an uploaded certificate."""
    taxii_conf: dict = get_taxii_conf(settings, payload.target)
    return await post_pkcs12_user(taxii_conf, req, payload.payload)


class RootPayload(BaseModel):
    apiRoot: dict
    target: str
    create: bool


@router.post("/api-root")
async def create_api_root(req: Request, payload: RootPayload, settings: Settings = Depends(get_settings)) -> dict:
    """Create or replace an API root."""
    taxii_conf: dict = get_taxii_conf(settings, payload.target)
    return await post_root(taxii_conf, req, payload.apiRoot, payload.create)


class CollectionPayload(BaseModel):
    collection: dict
    target: str
    create: bool


@router.post("/collection")
async def create_collection(
    req: Request,
    payload: CollectionPayload,
    settings: Settings = Depends(get_settings),
) -> dict:
    """Create or replace a collection."""
    taxii_conf: dict = get_taxii_conf(settings, payload.target)
    return await post_collection(taxii_conf, req, payload.collection, payload.create)


class GroupPayload(BaseModel):
    target: str
    payload: dict


@router.post("/group")
async def create_group(req: Request, payload: GroupPayload, settings: Settings = Depends(get_settings)) -> dict:
    """Create or update a marking group."""
    taxii_conf: dict = get_taxii_conf(settings, payload.target)
    return await post_group(taxii_conf, req, payload.payload)


class AliasPayload(BaseModel):
    target: str
    fragment: str
    payload: dict


@router.post("/api-root-alias")
async def update_alias(req: Request, payload: AliasPayload, settings: Settings = Depends(get_settings)) -> dict:
    """Set an API root's alias."""
    taxii_conf: dict = get_taxii_conf(settings, payload.target)
    return await update_root_alias(taxii_conf, req, payload.fragment, payload.payload)


class UpdateRootRWPayload(BaseModel):
    target: str
    fragment: str
    payload: dict


@router.post("/api-root-rw")
async def update_api_root_rw(
    req: Request, payload: UpdateRootRWPayload, settings: Settings = Depends(get_settings)
) -> dict:
    """Give roles read and write access to a collection within an API root, which also assigns it to that root."""
    taxii_conf: dict = get_taxii_conf(settings, payload.target)
    return await change_root_rw(taxii_conf, req, payload.payload, payload.fragment)


class UpdateCollectionsPayload(BaseModel):
    target: str
    payload: str | dict | list | bool
    collection: str
    type: str


@router.post("/update-collection")
async def update_collection(
    req: Request, payload: UpdateCollectionsPayload, settings: Settings = Depends(get_settings)
) -> dict:
    """Change one part of a collection, such as its title, alias or media types."""
    taxii_conf: dict = get_taxii_conf(settings, payload.target)
    return await change_collection(taxii_conf, req, payload.payload, payload.type, payload.collection)


class UserPayload(BaseModel):
    target: str
    payload: dict
    create: bool


@router.post("/user")
async def create_user(req: Request, payload: UserPayload, settings: Settings = Depends(get_settings)) -> dict:
    """Create or replace a TAXII user."""
    taxii_conf: dict = get_taxii_conf(settings, payload.target)
    return await post_user(taxii_conf, req, payload.payload, payload.create)


class DeleteRootParams(BaseModel):
    target: str
    fragment: str


@router.delete("/api-root")
async def delete_fragment(
    req: Request, params: DeleteRootParams = Depends(), settings: Settings = Depends(get_settings)
) -> dict:
    """Delete an API root."""
    taxii_conf: dict = get_taxii_conf(settings, params.target)
    return await remove_api_root(taxii_conf, req, params.fragment)


class DeleteCollectionParams(BaseModel):
    target: str
    id: str


@router.delete("/collection")
async def delete_collection(
    req: Request, params: DeleteCollectionParams = Depends(), settings: Settings = Depends(get_settings)
) -> dict:
    """Delete a collection."""
    taxii_conf: dict = get_taxii_conf(settings, params.target)
    return await remove_collection(taxii_conf, req, params.id)


class DeleteGroupParams(BaseModel):
    target: str
    group: str


@router.delete("/group")
async def delete_group(
    req: Request, params: DeleteGroupParams = Depends(), settings: Settings = Depends(get_settings)
) -> dict | None:
    """Delete a marking group."""
    taxii_conf: dict = get_taxii_conf(settings, params.target)
    return await remove_group(taxii_conf, req, params.group)


class DeleteUserParams(BaseModel):
    target: str
    user: str


@router.delete("/user")
async def delete_user(
    req: Request, params: DeleteUserParams = Depends(), settings: Settings = Depends(get_settings)
) -> dict:
    """Delete a TAXII user."""
    taxii_conf: dict = get_taxii_conf(settings, params.target)
    return await remove_user(taxii_conf, req, params.user)


class DeleteRoleParams(BaseModel):
    target: str
    role: str


@router.delete("/role")
async def delete_role(
    req: Request, params: DeleteRoleParams = Depends(), settings: Settings = Depends(get_settings)
) -> dict | None:
    """Delete a role from the TAXII server."""
    taxii_conf: dict = get_taxii_conf(settings, params.target)
    return await remove_role(taxii_conf, req, params.role)


@router.get("/client-jobs")
async def client_jobs(
    req: Request, params: AdminParams = Depends(), settings: Settings = Depends(get_settings)
) -> list:
    """List the TAXII sync jobs."""
    taxii_conf: dict = get_taxii_conf(settings, params.target)
    return await get_client_jobs(taxii_conf, req)


class ClientJobPayload(BaseModel):
    target: str
    payload: dict


@router.post("/client-job")
async def create_client_job(req: Request, payload: ClientJobPayload, settings: Settings = Depends(get_settings)) -> Any:
    """Create a TAXII sync job."""
    taxii_conf: dict = get_taxii_conf(settings, payload.target)
    return await post_client_job(taxii_conf, req, payload.payload)


class ClientJobSnapshotPayload(BaseModel):
    target: str
    job: str
    payload: dict


@router.post("/client-job/snapshot")
async def create_client_job_snapshot(
    req: Request, payload: ClientJobSnapshotPayload, settings: Settings = Depends(get_settings)
) -> Any:
    """Give a TAXII sync job its snapshot: the time window it works through."""
    taxii_conf: dict = get_taxii_conf(settings, payload.target)
    return await post_client_job_snapshot(taxii_conf, req, payload.job, payload.payload)


class DeleteClientJobParams(BaseModel):
    target: str
    job: str


@router.delete("/client-job")
async def delete_client_job(
    req: Request, params: DeleteClientJobParams = Depends(), settings: Settings = Depends(get_settings)
) -> Any:
    """Delete a TAXII sync job."""
    taxii_conf: dict = get_taxii_conf(settings, params.target)
    return await remove_client_job(taxii_conf, req, params.job)
