"""VirusTotal v3 lookups; responses are passed through unchanged for the VT dialog."""

from fastapi import APIRouter, Depends, HTTPException
from pydantic import BaseModel, Field

from api.virus_total import get_object, get_relationship, url_id
from startup.env import Settings, get_settings


def _require_enabled(settings: Settings = Depends(get_settings)) -> None:
    if not settings.vt_enabled or not settings.vt_key.get_secret_value():
        raise HTTPException(503, "VirusTotal integration is not enabled")


router = APIRouter(tags=["virus-total"], dependencies=[Depends(_require_enabled)])

_Indicator = Field(min_length=1, max_length=2048)
_Limit = Field(default=40, ge=1, le=40)
_Cursor = Field(default=None, max_length=2048)


class HashBody(BaseModel):
    hash: str = _Indicator


class SigmaRuleBody(BaseModel):
    ruleId: str = _Indicator


class IpBody(BaseModel):
    ip: str = _Indicator


class IpRelationBody(IpBody):
    limit: int = _Limit
    cursor: str | None = _Cursor


class DomainBody(BaseModel):
    domain: str = _Indicator


class DomainRelationBody(DomainBody):
    limit: int = _Limit
    cursor: str | None = _Cursor


class UrlBody(BaseModel):
    url: str = _Indicator


# --- Files / Sigma ---


@router.post("/get-hash")
async def get_hash(body: HashBody, settings: Settings = Depends(get_settings)) -> dict:
    return await get_object(settings, "files", body.hash)


@router.post("/get-hash-ttp")
async def get_hash_ttp(body: HashBody, settings: Settings = Depends(get_settings)) -> dict:
    return await get_object(settings, "files", body.hash, "behaviour_mitre_trees")


@router.post("/get-sigma-rule")
async def get_sigma_rule(body: SigmaRuleBody, settings: Settings = Depends(get_settings)) -> dict:
    return await get_object(settings, "sigma_rules", body.ruleId)


# --- IP addresses ---


@router.post("/get-ip")
async def get_ip(body: IpBody, settings: Settings = Depends(get_settings)) -> dict:
    return await get_object(settings, "ip_addresses", body.ip)


@router.post("/get-ip-resolutions")
async def get_ip_resolutions(body: IpRelationBody, settings: Settings = Depends(get_settings)) -> dict:
    return await get_relationship(settings, "ip_addresses", body.ip, "resolutions", body.limit, body.cursor)


@router.post("/get-ip-communicating-files")
async def get_ip_communicating_files(body: IpRelationBody, settings: Settings = Depends(get_settings)) -> dict:
    return await get_relationship(settings, "ip_addresses", body.ip, "communicating_files", body.limit, body.cursor)


@router.post("/get-ip-referrer-files")
async def get_ip_referrer_files(body: IpRelationBody, settings: Settings = Depends(get_settings)) -> dict:
    return await get_relationship(settings, "ip_addresses", body.ip, "referrer_files", body.limit, body.cursor)


@router.post("/get-ip-historical-whois")
async def get_ip_historical_whois(body: IpRelationBody, settings: Settings = Depends(get_settings)) -> dict:
    return await get_relationship(settings, "ip_addresses", body.ip, "historical_whois", body.limit, body.cursor)


@router.post("/get-ip-historical-ssl-certs")
async def get_ip_historical_ssl_certs(body: IpRelationBody, settings: Settings = Depends(get_settings)) -> dict:
    return await get_relationship(
        settings, "ip_addresses", body.ip, "historical_ssl_certificates", body.limit, body.cursor
    )


# --- Domains ---


@router.post("/get-domain")
async def get_domain(body: DomainBody, settings: Settings = Depends(get_settings)) -> dict:
    return await get_object(settings, "domains", body.domain)


@router.post("/get-domain-resolutions")
async def get_domain_resolutions(body: DomainRelationBody, settings: Settings = Depends(get_settings)) -> dict:
    return await get_relationship(settings, "domains", body.domain, "resolutions", body.limit, body.cursor)


@router.post("/get-domain-communicating-files")
async def get_domain_communicating_files(body: DomainRelationBody, settings: Settings = Depends(get_settings)) -> dict:
    return await get_relationship(settings, "domains", body.domain, "communicating_files", body.limit, body.cursor)


@router.post("/get-domain-referrer-files")
async def get_domain_referrer_files(body: DomainRelationBody, settings: Settings = Depends(get_settings)) -> dict:
    return await get_relationship(settings, "domains", body.domain, "referrer_files", body.limit, body.cursor)


@router.post("/get-domain-subdomains")
async def get_domain_subdomains(body: DomainRelationBody, settings: Settings = Depends(get_settings)) -> dict:
    return await get_relationship(settings, "domains", body.domain, "subdomains", body.limit, body.cursor)


@router.post("/get-domain-historical-whois")
async def get_domain_historical_whois(body: DomainRelationBody, settings: Settings = Depends(get_settings)) -> dict:
    return await get_relationship(settings, "domains", body.domain, "historical_whois", body.limit, body.cursor)


@router.post("/get-domain-historical-ssl-certs")
async def get_domain_historical_ssl_certs(body: DomainRelationBody, settings: Settings = Depends(get_settings)) -> dict:
    return await get_relationship(
        settings, "domains", body.domain, "historical_ssl_certificates", body.limit, body.cursor
    )


# --- URLs ---


@router.post("/get-url")
async def get_url(body: UrlBody, settings: Settings = Depends(get_settings)) -> dict:
    return await get_object(settings, "urls", url_id(body.url))


@router.post("/get-url-serving-ip")
async def get_url_serving_ip(body: UrlBody, settings: Settings = Depends(get_settings)) -> dict:
    return await get_object(settings, "urls", url_id(body.url), "last_serving_ip_address")
