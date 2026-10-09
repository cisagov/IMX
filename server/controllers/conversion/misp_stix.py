"""Synchronous MISP/STIX engines run by endpoint worker threads."""

from fastapi import HTTPException
from misp_stix_converter import ExternalSTIX2toMISPParser, InternalSTIX2toMISPParser, MISPtoSTIX21Parser
from stix2 import parse


def convert_misp(source: dict) -> str:
    parser = MISPtoSTIX21Parser()
    try:
        if "Event" in source:
            parser.parse_misp_event(source)
        elif "Attribute" in source:
            parser.parse_misp_attribute(source)
        else:
            raise HTTPException(400, "Source does not include supported MISP object type")
        return str(parser.bundle)
    except (ValueError, KeyError, TypeError, AttributeError) as exc:
        raise HTTPException(400, "Invalid MISP conversion data") from exc


def convert_stix(source: dict) -> str:
    objects = source["bundle"].get("objects", [])
    if not isinstance(objects, list):
        raise HTTPException(400, "Bundle objects must be a JSON array")
    from_misp = any(
        isinstance(obj, dict) and 'misp:tool="MISP-STIX-Converter"' in obj.get("labels", []) for obj in objects
    )
    parser = InternalSTIX2toMISPParser() if from_misp else ExternalSTIX2toMISPParser()
    try:
        parser.load_stix_bundle(parse(source["bundle"], allow_custom=True))
        parser.parse_stix_bundle(title=source["title"], producer=source["producer"])
        return str(parser.misp_event.to_json(indent=4))
    except (ValueError, KeyError, TypeError, AttributeError) as exc:
        raise HTTPException(400, "Invalid STIX conversion data") from exc
