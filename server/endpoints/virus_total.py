"""VirusTotal v3 lookups; responses are passed through unchanged for the VT dialog."""

from typing import Annotated

from fastapi import APIRouter, Depends, HTTPException, Query
from pydantic import BaseModel, Field

from api.virus_total import get_object, get_relationship, url_id
from startup.env import Settings, get_settings


def _require_enabled(settings: Settings = Depends(get_settings)) -> None:
    if not settings.vt_enabled or not settings.vt_key.get_secret_value():
        raise HTTPException(503, "VirusTotal integration is not enabled")


router = APIRouter(prefix="/vt", tags=["virus-total"], dependencies=[Depends(_require_enabled)])

_Indicator = Field(min_length=1, max_length=2048)
_Limit = Field(default=40, ge=1, le=40)
_Cursor = Field(default=None, max_length=2048)


class HashParams(BaseModel):
    hash: str = _Indicator


class SigmaRuleParams(BaseModel):
    ruleId: str = _Indicator


class IpParams(BaseModel):
    ip: str = _Indicator


class IpRelationParams(IpParams):
    limit: int = _Limit
    cursor: str | None = _Cursor


class DomainParams(BaseModel):
    domain: str = _Indicator


class DomainRelationParams(DomainParams):
    limit: int = _Limit
    cursor: str | None = _Cursor


class UrlParams(BaseModel):
    url: str = _Indicator


# --- Files / Sigma ---


@router.get("/hash")
async def get_hash(params: Annotated[HashParams, Query()], settings: Settings = Depends(get_settings)) -> dict:
    return await get_object(settings, "files", params.hash)


@router.get("/hash-ttp")
async def get_hash_ttp(params: Annotated[HashParams, Query()], settings: Settings = Depends(get_settings)) -> dict:
    return await get_object(settings, "files", params.hash, "behaviour_mitre_trees")


@router.get("/sigma-rule")
async def get_sigma_rule(
    params: Annotated[SigmaRuleParams, Query()], settings: Settings = Depends(get_settings)
) -> dict:
    return await get_object(settings, "sigma_rules", params.ruleId)


# --- IP addresses ---


@router.get("/ip")
async def get_ip(params: Annotated[IpParams, Query()], settings: Settings = Depends(get_settings)) -> dict:
    return await get_object(settings, "ip_addresses", params.ip)


@router.get("/ip-resolutions")
async def get_ip_resolutions(
    params: Annotated[IpRelationParams, Query()], settings: Settings = Depends(get_settings)
) -> dict:
    return await get_relationship(settings, "ip_addresses", params.ip, "resolutions", params.limit, params.cursor)


@router.get("/ip-communicating-files")
async def get_ip_communicating_files(
    params: Annotated[IpRelationParams, Query()], settings: Settings = Depends(get_settings)
) -> dict:
    return await get_relationship(
        settings, "ip_addresses", params.ip, "communicating_files", params.limit, params.cursor
    )


@router.get("/ip-referrer-files")
async def get_ip_referrer_files(
    params: Annotated[IpRelationParams, Query()], settings: Settings = Depends(get_settings)
) -> dict:
    return await get_relationship(settings, "ip_addresses", params.ip, "referrer_files", params.limit, params.cursor)


@router.get("/ip-historical-whois")
async def get_ip_historical_whois(
    params: Annotated[IpRelationParams, Query()], settings: Settings = Depends(get_settings)
) -> dict:
    return await get_relationship(settings, "ip_addresses", params.ip, "historical_whois", params.limit, params.cursor)


@router.get("/ip-historical-ssl-certs")
async def get_ip_historical_ssl_certs(
    params: Annotated[IpRelationParams, Query()], settings: Settings = Depends(get_settings)
) -> dict:
    return await get_relationship(
        settings, "ip_addresses", params.ip, "historical_ssl_certificates", params.limit, params.cursor
    )


# --- Domains ---


@router.get("/domain")
async def get_domain(params: Annotated[DomainParams, Query()], settings: Settings = Depends(get_settings)) -> dict:
    return await get_object(settings, "domains", params.domain)


@router.get("/domain-resolutions")
async def get_domain_resolutions(
    params: Annotated[DomainRelationParams, Query()], settings: Settings = Depends(get_settings)
) -> dict:
    return await get_relationship(settings, "domains", params.domain, "resolutions", params.limit, params.cursor)


@router.get("/domain-communicating-files")
async def get_domain_communicating_files(
    params: Annotated[DomainRelationParams, Query()], settings: Settings = Depends(get_settings)
) -> dict:
    return await get_relationship(
        settings, "domains", params.domain, "communicating_files", params.limit, params.cursor
    )


@router.get("/domain-referrer-files")
async def get_domain_referrer_files(
    params: Annotated[DomainRelationParams, Query()], settings: Settings = Depends(get_settings)
) -> dict:
    return await get_relationship(settings, "domains", params.domain, "referrer_files", params.limit, params.cursor)


@router.get("/domain-subdomains")
async def get_domain_subdomains(
    params: Annotated[DomainRelationParams, Query()], settings: Settings = Depends(get_settings)
) -> dict:
    return await get_relationship(settings, "domains", params.domain, "subdomains", params.limit, params.cursor)


@router.get("/domain-historical-whois")
async def get_domain_historical_whois(
    params: Annotated[DomainRelationParams, Query()], settings: Settings = Depends(get_settings)
) -> dict:
    return await get_relationship(settings, "domains", params.domain, "historical_whois", params.limit, params.cursor)


@router.get("/domain-historical-ssl-certs")
async def get_domain_historical_ssl_certs(
    params: Annotated[DomainRelationParams, Query()], settings: Settings = Depends(get_settings)
) -> dict:
    return await get_relationship(
        settings, "domains", params.domain, "historical_ssl_certificates", params.limit, params.cursor
    )


# --- URLs ---


@router.get("/url")
async def get_url(params: Annotated[UrlParams, Query()], settings: Settings = Depends(get_settings)) -> dict:
    return await get_object(settings, "urls", url_id(params.url))


@router.get("/url-serving-ip")
async def get_url_serving_ip(params: Annotated[UrlParams, Query()], settings: Settings = Depends(get_settings)) -> dict:
    return await get_object(settings, "urls", url_id(params.url), "last_serving_ip_address")
