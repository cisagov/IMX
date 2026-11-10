"""Turn Analyst1 evidence packages into STIX 1.1 (AIS) XML.

Ported from the legacy Node ``functions/stix-1.js`` formatter: the evidence package
and its selected indicators become the ``main``/``indicator``/details nodes that
``produce_xml`` already understands.
"""

import logging

from fastapi import HTTPException

from api.analyst1 import get_actor, get_evidence, get_evidence_indicators
from controllers.conversion.doc_factory import produce_xml
from startup.env import Settings

_logger = logging.getLogger(__name__)

_INDICATOR_TYPES = {
    "domain": "Domain Watchlist",
    "ipv4": "IP Watchlist",
    "ipv6": "IP Watchlist",
    "ip": "IP Watchlist",
    "email": "Malicious E-mail",
    "file": "File Hash Watchlist",
    "string": "Malware Artifacts",
    "mutex": "Malware Artifacts",
    "httprequest": "URL Watchlist",
    "smtpboolean": "URL Watchlist",
    "url": "URL Watchlist",
}
_TLP_ALIASES = {"CLEAR": "WHITE", "AMBER+STRICT": "AMBER", "AMBERSTRICT": "AMBER"}
_ACCEPTED_REPORT_TLPS = ("GREEN", "WHITE", "AMBER")
_HASH_TYPES = ("md5", "sha1", "sha256", "sha512", "ssdeep")
# Same escaping as the npm ``xml`` package the legacy endpoint used.
_XML_ESCAPES = str.maketrans({"&": "&amp;", "<": "&lt;", ">": "&gt;", '"': "&quot;", "'": "&apos;"})
_CONVERSION_ERRORS = (ValueError, KeyError, TypeError, AttributeError)


def _drop_none(attribs: dict) -> dict:
    return {key: value for key, value in attribs.items() if value is not None}


def _name(field: dict | None) -> str | None:
    return field.get("name") if isinstance(field, dict) else None


def _is_fouo(field: dict | None) -> bool:
    return isinstance(field, dict) and "fouo" in str(field.get("classification") or "").lower()


def _add_slashes(value: str | None) -> str | None:
    return value.replace("\\", "\\\\") if value is not None else None


def _details_type(ind_type: str, name: str | None) -> str:
    if ind_type in ("httprequest", "domain", "fqdn"):
        return "fqdn"
    if ind_type in ("mutex", "string"):
        return "mutex"
    if ind_type == "ip" and name:
        if "." in name:
            return "ipv4"
        if ":" in name:
            return "ipv6"
    return ind_type


def _hashes(indicator: dict) -> dict:
    result: dict = {}
    for entry in indicator.get("hashes") or []:
        hash_type = str(entry.get("type") or "").lower()
        if hash_type in _HASH_TYPES and entry.get("value") is not None:
            result[hash_type] = entry["value"]
    return result


def _details_attribs(indicator: dict, details_type: str) -> dict:
    name = _name(indicator.get("value"))
    if details_type == "fqdn":
        return {"fqdn": _add_slashes(name)}
    if details_type == "email":
        subjects = indicator.get("subjects") or []
        return {"sfrom": name, "subject": _name(subjects[0]) if subjects else None}
    if details_type == "file":
        file_names = "; ".join(n for n in (_name(f) for f in indicator.get("fileNames") or []) if n)
        size = indicator.get("fileSize")
        return {
            "filename": file_names or None,
            "path": _add_slashes(_name(indicator.get("path"))),
            "size": size.get("value") if isinstance(size, dict) else None,
            **_hashes(indicator),
        }
    if details_type in ("ip", "ipv4"):
        return {"ip": name}
    if details_type == "ipv6":
        return {"ipv6": name}
    if details_type == "mutex":
        return {"mutex": name}
    if details_type == "url":
        return {"url": name}
    if details_type == "ua":
        return {"useragent": name}
    return {}


def format_evidence(evidence: dict, indicators: list[dict]) -> list[dict]:
    """Build the ``produce_xml`` node list for one evidence package."""
    tlp = evidence.get("tlp")
    patterns = (evidence.get("attackPattern") or {}).get("idNamePairs")
    nodes: list[dict] = [
        {
            "type": "main",
            "guid": f"A-{evidence.get('id')}",
            "attribs": _drop_none(
                {
                    "doctitle": _name(evidence.get("title")) or "",
                    "docid": f"TPG-{evidence.get('id')}",
                    "overview": _name(evidence.get("description")) or "",
                    "produced": (evidence.get("reportedDate") or {}).get("date"),
                    "intent": "Indicators",
                    "fouo": "1" if _is_fouo(evidence.get("title")) else None,
                    "tlp": tlp.upper() if tlp else "NO_TLP_PROVIDED",
                    "patterns": [p.get("name") for p in patterns] if patterns else None,
                    "consent": "EVERYONE",
                    "org_name": "CISA",
                    "org_country": "US",
                    "org_admin": "US-DC",
                    "org_sector": "Government National",
                    "org_source": "NONFED",
                    "proprietary": "false",
                }
            ),
        }
    ]

    for indicator in indicators:
        ind_type = str(indicator.get("type") or "").lower()
        name = _name(indicator.get("value"))
        activity = indicator.get("activityDates") or []
        ind_tlp = str(indicator.get("tlp") or "").upper()
        nodes.append(
            {
                "type": "indicator",
                "guid": f"B-{indicator.get('id')}",
                "attribs": _drop_none(
                    {
                        "name": name,
                        "type": _INDICATOR_TYPES.get(ind_type),
                        "sighted": activity[0].get("date") if activity else None,
                        "phase": _name(indicator.get("exploitStage")),
                        "fouo": "1" if _is_fouo(indicator.get("description")) else None,
                        "tlp": _TLP_ALIASES.get(ind_tlp, ind_tlp) or None,
                    }
                ),
            }
        )
        details_type = _details_type(ind_type, name)
        nodes.append(
            {
                "type": details_type,
                "guid": f"C-{indicator.get('id')}",
                "attribs": _drop_none(_details_attribs(indicator, details_type)),
            }
        )
    return nodes


async def get_evidence_package(settings: Settings, evidence_id, indicator_ids: list | None) -> dict:
    """Port of the legacy ``getAllDataForEvidencePkg``: evidence, actor countries, selected indicators."""
    evidence = await get_evidence(settings, evidence_id)

    for pair in (evidence.get("actors") or {}).get("idNamePairs") or []:
        actor = await get_actor(settings, pair.get("id"))
        found = (actor.get("results") or [None])[0] if isinstance(actor, dict) else None
        country = _name((found or actor or {}).get("country"))
        if country:
            pair["country"] = country
        else:
            _logger.info("No country listed for actor %s", pair.get("id"))

    indicators = await get_evidence_indicators(settings, evidence_id, tolerate_errors=True)
    if indicator_ids is not None:
        evidence["indicators"] = [i for i in indicators if i.get("id") in indicator_ids]
    return evidence


def _require_accepted_tlp(evidence: dict) -> None:
    """Reject a report whose TLP may not be exported, before conversion can omit the marking."""
    tlp = str(evidence.get("tlp") or "").upper()
    if tlp not in _ACCEPTED_REPORT_TLPS:
        found = f"TLP {tlp} is not accepted" if tlp else "The report has no TLP"
        raise ValueError(f"{found}. Accepted TLPs are GREEN, WHITE and AMBER.")


async def _render_package(settings: Settings, evidence_id, indicator_ids: list | None) -> str:
    """Fetch an evidence package plus its selected indicators and render STIX 1.1 AIS XML."""
    evidence = await get_evidence_package(settings, evidence_id, indicator_ids)
    _require_accepted_tlp(evidence)
    return produce_xml(format_evidence(evidence, evidence.get("indicators") or []), "ais")


async def get_stix_one(settings: Settings, body) -> str:
    """Port of the legacy Node ``POST /get-stix-one`` handler.

    Each package in ``body["evPkgs"]`` is rendered as STIX 1.1 AIS XML, XML-escaped and
    concatenated (the npm ``xml`` package's output, which the client decodes). A failed
    package does not stop the rest, but the call then fails with the last package's error.
    """
    ev_pkgs = body.get("evPkgs") if isinstance(body, dict) else None
    if not isinstance(ev_pkgs, list) or not ev_pkgs:
        raise HTTPException(400, "No evPkgs found")

    documents: list[str] = []
    error: tuple[int, str] | None = None
    for index, ev in enumerate(ev_pkgs):
        ev_id = ev.get("evID") if isinstance(ev, dict) else None
        if ev_id is None:
            raise HTTPException(403, f"EV Package Number: {index} not found.")
        ind_ids = ev.get("indIDs")
        if not ind_ids:
            _logger.info("EV Package Number %s has no ind ids", index)

        try:
            xml = await _render_package(settings, ev_id, ind_ids if isinstance(ind_ids, list) else None)
            documents.append(xml.translate(_XML_ESCAPES))
        except _CONVERSION_ERRORS as exc:
            _logger.warning("STIX 1.1 conversion failed for evidence %s: %s", ev_id, exc)
            reason = str(exc) if isinstance(exc, ValueError) else "The report contains invalid or missing data."
            error = (400, f"STIX 1.1 conversion failed for evidence {ev_id}: {reason}")
        except HTTPException as exc:
            _logger.warning("Analyst1 lookup failed for evidence %s: %s", ev_id, exc.detail)
            error = (500, str(exc.detail))

    if error:
        raise HTTPException(*error)
    return "".join(documents)
