from typing import Any

from fastapi import APIRouter, Depends, Request
from pydantic import BaseModel, Field

from controllers.admin import (
    change_collection,
    change_root_rw,
    get_api_roots,
    get_cert_user,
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
    post_cert_user,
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
    remove_cert_user,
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
    taxii_conf: dict = get_taxii_conf(settings, params.target)
    return await get_api_roots(taxii_conf, req)


@router.get("/collections")
async def collections(
    req: Request, params: AdminParams = Depends(), settings: Settings = Depends(get_settings)
) -> list:
    taxii_conf: dict = get_taxii_conf(settings, params.target)
    return await get_collections(taxii_conf, req)


class CollectionsParams(BaseModel):
    target: str
    fragment: str


@router.get("/collection")
async def fragments(
    req: Request, params: CollectionsParams = Depends(), settings: Settings = Depends(get_settings)
) -> dict:
    taxii_conf: dict = get_taxii_conf(settings, params.target)
    return await get_fragments(taxii_conf, req, params.fragment)


class CuiParams(BaseModel):
    target: str
    fragment: str
    collection: str
    token: str


@router.get("/cui")
async def cui(req: Request, params: CuiParams = Depends(), settings: Settings = Depends(get_settings)) -> dict:
    taxii_conf: dict = get_taxii_conf(settings, params.target)
    return await get_cui(taxii_conf, req, params.fragment, params.collection, params.token)


class GroupsParams(BaseModel):
    target: str


@router.get("/groups")
async def groups(req: Request, params: GroupsParams = Depends(), settings: Settings = Depends(get_settings)) -> list:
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
    taxii_conf: dict = get_taxii_conf(settings, params.target)
    return await get_lenients(taxii_conf, req, params.fragment, params.collection)


class RoleParams(BaseModel):
    target: str
    role: str


@router.get("/role")
async def role(req: Request, params: RoleParams = Depends(), settings: Settings = Depends(get_settings)) -> dict:
    taxii_conf: dict = get_taxii_conf(settings, params.target)
    return await get_role(taxii_conf, req, params.role)


class RolesParams(BaseModel):
    target: str


@router.get("/roles")
async def roles(req: Request, params: RolesParams = Depends(), settings: Settings = Depends(get_settings)) -> list:
    taxii_conf: dict = get_taxii_conf(settings, params.target)
    return await get_roles(taxii_conf, req)


class UsersParams(BaseModel):
    target: str


@router.get("/users")
async def users(req: Request, params: UsersParams = Depends(), settings: Settings = Depends(get_settings)) -> list:
    taxii_conf: dict = get_taxii_conf(settings, params.target)
    return await get_taxii_users(taxii_conf, req)


@router.get("/sso-users")
async def sso_users(req: Request, settings: Settings = Depends(get_settings)) -> list:
    return await get_sso_users(req, settings)


@router.get("/sso-roles")
async def sso_roles(req: Request, settings: Settings = Depends(get_settings)) -> list[str]:
    return await get_sso_roles(req, settings)


class SsoRolePayload(BaseModel):
    role: str = Field(min_length=1)


@router.post("/sso-role")
async def create_sso_role(req: Request, payload: SsoRolePayload, settings: Settings = Depends(get_settings)) -> dict:
    return await post_sso_role(req, payload.role, settings)


class SsoRoleParams(BaseModel):
    role: str = Field(min_length=1)


@router.delete("/sso-role")
async def delete_sso_role(
    req: Request, params: SsoRoleParams = Depends(), settings: Settings = Depends(get_settings)
) -> dict:
    return await remove_sso_role(req, params.role, settings)


class CertParams(BaseModel):
    user: str


@router.get("/cert/user")
async def cert_user(params: CertParams = Depends()) -> dict | None:
    return await get_cert_user(params.user)


class LenientsPayload(BaseModel):
    target: str
    fragment: str
    validations: list
    collection: str


@router.post("/lenients")
async def create_lenients(req: Request, payload: LenientsPayload, settings: Settings = Depends(get_settings)) -> dict:
    taxii_conf: dict = get_taxii_conf(settings, payload.target)
    return await post_lenient(taxii_conf, req, payload.fragment, payload.collection, payload.validations)


class PKCS12Payload(BaseModel):
    target: str
    payload: dict


@router.post("/pkcs12")
async def create_pkcs12_user(req: Request, payload: PKCS12Payload, settings: Settings = Depends(get_settings)) -> dict:
    taxii_conf: dict = get_taxii_conf(settings, payload.target)
    return await post_pkcs12_user(taxii_conf, req, payload.payload)


class RootPayload(BaseModel):
    apiRoot: dict
    target: str
    create: bool


@router.post("/api-root")
async def create_api_root(req: Request, payload: RootPayload, settings: Settings = Depends(get_settings)) -> dict:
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
    taxii_conf: dict = get_taxii_conf(settings, payload.target)
    return await post_collection(taxii_conf, req, payload.collection, payload.create)


class GroupPayload(BaseModel):
    target: str
    payload: dict


@router.post("/group")
async def create_group(req: Request, payload: GroupPayload, settings: Settings = Depends(get_settings)) -> dict:
    taxii_conf: dict = get_taxii_conf(settings, payload.target)
    return await post_group(taxii_conf, req, payload.payload)


class AliasPayload(BaseModel):
    target: str
    fragment: str
    payload: dict


@router.post("/api-root-alias")
async def update_alias(req: Request, payload: AliasPayload, settings: Settings = Depends(get_settings)) -> dict:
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
    taxii_conf: dict = get_taxii_conf(settings, payload.target)
    return await change_collection(taxii_conf, req, payload.payload, payload.type, payload.collection)


class UserPayload(BaseModel):
    target: str
    payload: dict
    create: bool


@router.post("/user")
async def create_user(req: Request, payload: UserPayload, settings: Settings = Depends(get_settings)) -> dict:
    taxii_conf: dict = get_taxii_conf(settings, payload.target)
    return await post_user(taxii_conf, req, payload.payload, payload.create)


class PostCertPayload(BaseModel):
    user: dict


@router.post("/cert/user")
async def create_cert_user(payload: PostCertPayload) -> dict:
    return await post_cert_user(payload.user)


class DeleteRootParams(BaseModel):
    target: str
    fragment: str


@router.delete("/api-root")
async def delete_fragment(
    req: Request, params: DeleteRootParams = Depends(), settings: Settings = Depends(get_settings)
) -> dict:
    taxii_conf: dict = get_taxii_conf(settings, params.target)
    return await remove_api_root(taxii_conf, req, params.fragment)


class DeleteCollectionParams(BaseModel):
    target: str
    id: str


@router.delete("/collection")
async def delete_collection(
    req: Request, params: DeleteCollectionParams = Depends(), settings: Settings = Depends(get_settings)
) -> dict:
    taxii_conf: dict = get_taxii_conf(settings, params.target)
    return await remove_collection(taxii_conf, req, params.id)


class DeleteGroupParams(BaseModel):
    target: str
    group: str


@router.delete("/group")
async def delete_group(
    req: Request, params: DeleteGroupParams = Depends(), settings: Settings = Depends(get_settings)
) -> dict:
    taxii_conf: dict = get_taxii_conf(settings, params.target)
    return await remove_group(taxii_conf, req, params.group)


class DeleteUserParams(BaseModel):
    target: str
    user: str


@router.delete("/user")
async def delete_user(
    req: Request, params: DeleteUserParams = Depends(), settings: Settings = Depends(get_settings)
) -> dict:
    taxii_conf: dict = get_taxii_conf(settings, params.target)
    return await remove_user(taxii_conf, req, params.user)


class DeleteRoleParams(BaseModel):
    target: str
    role: str


@router.delete("/role")
async def delete_role(
    req: Request, params: DeleteRoleParams = Depends(), settings: Settings = Depends(get_settings)
) -> dict:
    taxii_conf: dict = get_taxii_conf(settings, params.target)
    return await remove_role(taxii_conf, req, params.role)


class DeleteCertParams(BaseModel):
    user: str


@router.delete("/cert/user")
async def delete_cert_user(params: DeleteCertParams = Depends()) -> dict:
    return await remove_cert_user(params.user)


@router.get("/client-jobs")
async def client_jobs(
    req: Request, params: AdminParams = Depends(), settings: Settings = Depends(get_settings)
) -> list:
    taxii_conf: dict = get_taxii_conf(settings, params.target)
    return await get_client_jobs(taxii_conf, req)


class ClientJobPayload(BaseModel):
    target: str
    payload: dict


@router.post("/client-job")
async def create_client_job(req: Request, payload: ClientJobPayload, settings: Settings = Depends(get_settings)) -> Any:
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
    taxii_conf: dict = get_taxii_conf(settings, payload.target)
    return await post_client_job_snapshot(taxii_conf, req, payload.job, payload.payload)


class DeleteClientJobParams(BaseModel):
    target: str
    job: str


@router.delete("/client-job")
async def delete_client_job(
    req: Request, params: DeleteClientJobParams = Depends(), settings: Settings = Depends(get_settings)
) -> Any:
    taxii_conf: dict = get_taxii_conf(settings, params.target)
    return await remove_client_job(taxii_conf, req, params.job)
