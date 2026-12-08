import ssl
from dataclasses import dataclass
from typing import Any

import httpx
from fastapi import HTTPException, Request

from api.http import BearerAuth, build_pkcs12_ssl_context, request
from api.oidc import get_token
from logger import log_error, log_info


@dataclass(frozen=True)
class TaxiiAuth:
    auth: httpx.Auth | None = None
    verify: bool | ssl.SSLContext = True


async def _get_headers(conf: dict, req: Request | None = None) -> dict[str, str]:
    return {"Accept": "application/taxii+json;version=2.1", "Content-Type": "application/taxii+json;version=2.1"}


async def get_taxii_auth(conf: dict, req: Request | None = None) -> TaxiiAuth:
    verify: bool = bool(conf.get("ssl", True))
    auth_type = conf.get("auth")

    if auth_type == "basic":
        return TaxiiAuth(auth=httpx.BasicAuth(conf["username"], conf["password"]), verify=verify)
    if req is not None and auth_type == "oidc" and "imx" in str(conf.get("client")):
        token: str = req.headers.get("Authorization", "")
        return TaxiiAuth(auth=BearerAuth(token.removeprefix("Bearer ")), verify=verify)
    if auth_type == "oidc":
        oidc_conf: dict = {
            "url": conf.get("issuer"),
            "ssl": conf.get("auth_ssl"),
            "client_id": conf.get("client"),
            "client_secret": conf.get("secret"),
        }
        return TaxiiAuth(auth=BearerAuth(await get_token(oidc_conf)), verify=verify)
    if auth_type == "cert":
        pkcs12_data = conf.get("pkcs12")
        if not isinstance(pkcs12_data, str) or not pkcs12_data.strip():
            raise HTTPException(status_code=500, detail="Missing PKCS#12 certificate for TAXII server")
        password = conf.get("password")
        if password is not None and not isinstance(password, str):
            raise HTTPException(status_code=500, detail="Invalid PKCS#12 password for TAXII server")
        try:
            ssl_context = build_pkcs12_ssl_context(
                pkcs12_data, password, verify=verify, max_tls_version=conf.get("tls_version", None)
            )
        except ValueError as exc:
            log_error(
                error_type="TaxiiCertError",
                message="Invalid PKCS#12 certificate configuration for TAXII server",
                status_code=500,
                details=str(exc),
            )
            raise HTTPException(
                status_code=500, detail="Invalid PKCS#12 certificate configuration for TAXII server"
            ) from exc
        return TaxiiAuth(auth=None, verify=ssl_context)
    return TaxiiAuth(auth=None, verify=verify)


async def _request(
    method: str,
    url: str,
    conf: dict,
    req: Request | None = None,
    payload: dict[str, Any] | None = None,
    custom_headers: dict | None = None,
    include_headers: bool = False,
    raise_status: bool | None = True,
) -> Any:
    if custom_headers:
        headers = custom_headers
    else:
        headers: dict[str, str] = await _get_headers(conf, req)

    target_url = conf.get("override_url", None)
    if target_url is not None:
        og_url = conf.get("url", "")
        url = url.replace(og_url, target_url)
        log_info("TAXII OVERRIDE URL", f"{og_url} -> {target_url}")

    taxii_auth: TaxiiAuth = await get_taxii_auth(conf, req)
    return await request(
        method=method,
        url=url,
        auth=taxii_auth.auth,
        verify=taxii_auth.verify,
        headers=headers,
        json=payload,
        include_headers=include_headers,
        timeout=conf.get("timeout", 5.0),
        proxy=conf.get("proxy", None),
        raise_status=raise_status,
    )


async def discovery(conf: dict, req: Request | None) -> dict:
    url: str = f"{(conf.get('url'))}/taxii2/"

    return await _request("get", url, conf, req)


async def root_info(conf: dict, req: Request, root_url: str, raise_status: bool | None = True) -> dict:
    return await _request("get", root_url, conf, req, raise_status=raise_status)


async def collections(conf: dict, req: Request, root_url: str, raise_status: bool | None = True) -> dict:
    url: str = f"{root_url}collections/"

    return await _request("get", url, conf, req, raise_status=raise_status)


async def collection_info(
    conf: dict,
    req: Request,
    root_url: str,
    collection_id: str,
) -> dict:
    url: str = f"{root_url}collections/{collection_id}/"

    return await _request("get", url, conf, req)


async def global_objects(conf: dict, req: Request, root_url: str | None, query: str, queryBody: dict) -> dict:
    if not root_url:
        server_url = conf.get("url")
        if not isinstance(server_url, str) or not server_url.strip():
            raise HTTPException(status_code=500, detail="TAXII server URL is not configured")

        server_url = server_url.rstrip("/")
        api_version = conf.get("api_version")
        api_path = f"/taxii/{api_version}" if api_version else ""
        if api_path and server_url.endswith(api_path):
            server_url = server_url[: -len(api_path)]
        root_url = f"{server_url.rstrip('/')}/"

    url: str = f"{root_url}ext/v1.0/search{query}"
    headers: dict = {
        "Accept": "*/*",
        "Content-Type": "application/json",
    }

    return await _request("post", url, conf, req, queryBody, headers)


async def objects(
    conf: dict, req: Request, root_url: str, collection_id: str, params: str
) -> tuple[dict, httpx.Headers]:
    url: str = f"{root_url}collections/{collection_id}/objects/{params}"

    return await _request("get", url, conf, req, include_headers=True)


async def single_object(conf: dict, req: Request, root_url: str, collection_id: str, object_id: str) -> dict:
    url: str = f"{root_url}collections/{collection_id}/objects/{object_id}/"

    return await _request("get", url, conf, req)


async def object_versions(conf: dict, req: Request, root_url: str, collection_id: str, object_id: str) -> dict:
    url: str = f"{root_url}collections/{collection_id}/objects/{object_id}/versions/"

    return await _request("get", url, conf, req)


async def manifests(conf: dict, req: Request, root_url: str, collection_id: str, params: str) -> dict:
    url: str = f"{root_url}collections/{collection_id}/manifest/{params}"

    return await _request("get", url, conf, req)


async def status(conf: dict, req: Request, root_url: str, status_id: str) -> dict:
    url: str = f"{root_url}status/{status_id}/"

    return await _request("get", url, conf, req)


async def delete_object(
    conf: dict, req: Request, root_url: str, collection_id: str, object_id: str, modified: str | None
) -> dict:
    if modified:
        url: str = f"{root_url}collections/{collection_id}/objects/{object_id}/?match[version]={modified}"
    else:
        url: str = f"{root_url}collections/{collection_id}/objects/{object_id}/"

    return await _request("delete", url, conf, req)


async def publish(bundle: dict[str, Any], conf: dict, req: Request, root_url: str, collection_id: str) -> dict:
    url: str = f"{root_url}collections/{collection_id}/objects/"

    return await _request("post", url, conf, req, bundle)


async def taxii_healthcheck(conf: dict) -> int:
    try:
        await discovery(conf, None)
        return 200
    except:  # noqa: E722
        return 500
