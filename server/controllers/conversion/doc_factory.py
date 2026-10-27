"""Render IMX reports as text, CSV, or legacy STIX documents."""

import csv
import io
import logging
import os
import textwrap
import uuid
from collections.abc import Iterator
from copy import deepcopy
from dataclasses import dataclass
from typing import Self

import lxml.etree as etree  # ty: ignore[unresolved-import]  # STIX installs this binary extension without stubs.

from controllers.conversion.STIXLinks import Node

_logger = logging.getLogger(__name__)

__version__ = os.getenv("VERSION")

_CSV_COLUMNS = (
    "INDICATOR_VALUE",
    "TYPE",
    "COMMENT",
    "ROLE",
    "ATTACK_PHASE",
    "OBSERVED_DATE",
    "HANDLING",
    "DESCRIPTION",
)
_DOCUMENT_HEADINGS = {
    "fqdn": "Host",
    "email": "Email",
    "file": "File",
    "ipv4": "Host",
    "ipv6": "Host",
    "link": "Link",
    "mutex": "Mutex",
    "netcon": "Host",
    "url": "Host",
    "ua": "Host",
    "registry": "File",
}
_DOCUMENT_FIELDS = {
    "sfrom": "Sender Address",
    "fqdn": "FQDN",
    "msgid": "Message ID",
    "xmailer": "X-Mailer",
    "subject": "Subject",
    "filename": "Filename",
    "path": "Path",
    "size": "Size",
    "md5": "MD5",
    "sha1": "Sha1",
    "sha256": "SHA256",
    "sha512": "SHA512",
    "mutex": "Mutex",
    "name": "Link visible text",
    "useragent": "User Agent",
    "ip": "IPv4 Address",
    "ipv6": "IPv6 Address",
    "source": "Source IPv4",
    "destination": "Destination IPv4",
    "sport": "Source Port",
    "dport": "Destination Port",
    "sproto": "Source Protocol",
    "dproto": "Destination Protocol",
}
_SPOOF_FLAGS = {
    "sfrom": "sspoofed",
    "ip": "spoofed",
    "ipv6": "spoofed",
    "source": "sspoofed",
    "destination": "dspoofed",
}
_DISCLAIMER = (
    "DISCLAIMER: CISA has not independently verified this information. CISA does not provide\r\n"
    "any warranties of any kind regarding this information. The information in this report\r\n"
    'is being provided "as is" for informational purposes only. CISA does not endorse any\r\n'
    "commercial entity, product, company, or service, including any entities, products, or\r\n"
    "services linked or referenced within this document. Any reference to specific commercial\r\n"
    "entities, products, processes, or services by service mark, trademark, manufacturer, or\r\n"
    "otherwise, does not constitute or imply endorsement, recommendation, or favoring by CISA.\r\n"
)
_TLP_NOTICES = {
    "RED": (
        "document is distributed as TLP:RED: Not for disclosure, restricted to\r\nparticipants only. "
        "Recipients may not share TLP:RED information with any parties outside of\r\nthe specific exchange, meeting,"
        " or conversation in which it was originally disclosed.\r\n"
    ),
    "AMBER": (
        "document is being shared subject to Traffic Light Protocol (TLP) marking TLP:AMBER.\r\n"
        "TLP:AMBER means that recipients may share TLP:AMBER information with members of their\r\n"
        "own organization and its clients on a need-to-know basis to protect their organization\r\n"
        "and its clients and prevent further harm.\r\n"
    ),
    "GREEN": (
        "document is being shared subject to Traffic Light Protocol (TLP) marking TLP:GREEN.\r\n"
        "TLP:GREEN means that recipients may share TLP:GREEN information with peers and partner\r\n"
        "organizations within their community, but not via publicly accessible channels. Unless\r\n"
        "otherwise specified, TLP:GREEN information may not be shared outside of the cybersecurity\r\n"
        "or cyber defense community.\r\n"
    ),
    "WHITE": (
        "document is being shared subject to Traffic Light Protocol (TLP) marking TLP:WHITE.\r\n"
        "TLP:WHITE means that recipients may share this information without restriction. Information\r\n"
        "is subject to standard copyright rules.\r\n"
    ),
}
_FOUO_NOTICE = (
    "WARNING: This document is FOR OFFICIAL USE ONLY (FOUO). It contains information\r\n"
    "that may be exempt from public release under the Freedom of Information Act (5\r\n"
    "U.S.C. 552). It is to be controlled, stored, handled, transmitted, distributed,\r\n"
    "and disposed of in accordance with DHS policy relating to FOUO information and\r\n"
    "is not to be released to the public or other personnel who do not have a valid\r\n"
    '"need-to-know" without prior approval of an authorized DHS official.\r\n'
)
_XML_NAMESPACES = {
    "stix": "http://stix.mitre.org/stix-1",
    "common": "http://stix.mitre.org/common-1",
    "marking": "http://data-marking.mitre.org/Marking-1",
    "xsi": "http://www.w3.org/2001/XMLSchema-instance",
    "ciq": "http://stix.mitre.org/extensions/Identity#CIQIdentity3.0-1",
}


def _report_items(data) -> Iterator[tuple[str, dict]]:
    for item in data:
        if "attribs" not in item:
            raise ValueError("VALUE ERROR: No [attribs] key found")
        if "type" not in item:
            raise ValueError("VALUE ERROR: No [type] key in attribs")
        yield item["type"], item["attribs"]


def produce_doc(data):
    """Render report nodes in order, applying each indicator to following observables."""
    _logger.info("docFactory.produce_doc: Entering")
    parts = []
    indicator = {}
    for kind, attributes in _report_items(data):
        if kind == "main":
            parts.append(_document_header(attributes))
        elif kind == "indicator":
            indicator = attributes
            parts.append(_document_indicator(attributes))
        else:
            parts.append(_document_observable(kind, attributes, indicator))
    _logger.info("docFactory.produce_doc: Exiting")
    return "".join(parts)


def _document_header(attributes: dict) -> str:
    parts = [attributes.get("doctitle", "No Document Title provided"), "\r\n"]
    if "tlp" in attributes:
        if attributes.get("fouo") == "1":
            parts.append("FOUO\r\n")
        parts.append("\r\n")
    parts.extend(
        [
            "Department of Homeland Security\r\n",
            "Cybersecurity and Infrastructure Security Agency (CISA) \r\n",
            "Reference Number: " + attributes["docid"] + "\r\n",
            "Report Date: " + attributes["produced"] + "\r\n\r\nNotification:\r\n\r\n",
            _DISCLAIMER,
            "This " + _TLP_NOTICES.get(attributes["tlp"], ""),
            "For more information on the Traffic Light Protocol, see\r\n",
            "https://www.cisa.gov/news-events/news/traffic-light-protocol-tlp-definitions-and-usage\r\n\r\n",
        ]
    )
    if attributes.get("fouo") == "1":
        parts.append(_FOUO_NOTICE)
    parts.append("\r\nSummary:\r\n\r\n")
    if "overview" in attributes:
        parts.append(_wrap(attributes["overview"], 80) + "\r\n\r\n")
    if "patterns" in attributes:
        parts.append("Attack Patterns:\r\n")
        parts.extend(pattern + "\r\n" for pattern in attributes["patterns"])
        parts.append("\r\n")
    return "".join(parts)


def _document_indicator(attributes: dict) -> str:
    text = "Indicators:\r\n\r\n"
    if "tlp" in attributes:
        handling = "TLP: " + attributes["tlp"]
        if attributes.get("fouo") == "1":
            handling += " FOUO"
        text += handling + "\r\n"
    return text


def _registry_name(attributes: dict) -> str:
    # IMX uses rname for registry value names; older payloads also used name.
    return attributes.get("rname", attributes.get("name", ""))


def _document_field(kind: str, key: str, value: str, attributes: dict) -> str:
    if key == "hive":
        registry = "\\".join((value, attributes.get("key", ""), _registry_name(attributes)))
        return "  Registry: " + registry + " = " + attributes.get("data", "") + "\r\n"
    label = _DOCUMENT_FIELDS.get(key)
    if key == "url" and kind in {"link", "url"}:
        label = "URI" if kind == "link" else "URL"
    if label is None:
        return ""
    spoof_flag = _SPOOF_FLAGS.get(key)
    suffix = " [spoofed]" if spoof_flag is not None and attributes.get(spoof_flag) == "1" else ""
    return "  " + label + ": " + value + suffix + "\r\n"


def _document_observable(kind: str, attributes: dict, indicator: dict) -> str:
    if kind not in _DOCUMENT_HEADINGS:
        raise ValueError("VALUE ERROR: Unrecognized [type] key in attribs")
    parts = [_DOCUMENT_HEADINGS[kind] + "\r\n"]
    parts.extend(_document_field(kind, key, value, attributes) for key, value in attributes.items())
    for key, label, suffix in (
        ("sighted", "Sighted", " [only single sightings used]"),
        ("phase", "Kill Chain Phase", ""),
        ("type", "Characterization", ""),
    ):
        value = indicator.get(key, "")
        if value != "":
            parts.append("  " + label + ": " + value + suffix + "\r\n")
    parts.append("  Notes: " + _wrap(indicator.get("desc", ""), 80) + "\r\n\r\n")
    return "".join(parts)


@dataclass(frozen=True)
class _CSVIndicator:
    _role: str = ""
    _phase: str = ""
    _observed: str = ""
    _handling: str = "TLP: "
    _description: str = ""

    @classmethod
    def _from_attributes(cls, attributes: dict) -> Self:
        phase = attributes.get("phase", "")[:50].upper()
        tlp = attributes.get("tlp", "")[:8].upper()
        fouo = "FOUO" if attributes.get("fouo") == "1" else ""
        return cls(
            _role=attributes.get("type", "")[:100].upper(),
            _phase="C2" if phase == "COMMAND AND CONTROL" else phase,
            _observed=attributes.get("sighted", "")[:100],
            _handling=f"TLP:{tlp} {fouo}",
            _description=attributes.get("desc", "")[:5000],
        )

    def _row(self, value: str, kind: str, comment: str, role: str | None = None) -> tuple[str, ...]:
        return (
            value,
            kind,
            comment,
            self._role if role is None else role,
            self._phase,
            self._observed,
            self._handling,
            self._description,
        )


def produce_csv(json):
    """Render eight-column CSV, letting the serializer escape each field's content."""
    _logger.info("docFactory.produce_csv: Entering")
    output = io.StringIO(newline="")
    writer = csv.writer(output, lineterminator="\r\n")
    writer.writerow(_CSV_COLUMNS)
    indicator = _CSVIndicator()
    for kind, attributes in _report_items(json):
        if kind == "main":
            writer.writerows(
                (pattern, "ATT&CK Technique", "", "Behavior / TTP", "", "", "", "")
                for pattern in attributes.get("patterns", [])
            )
        elif kind == "indicator":
            indicator = _CSVIndicator._from_attributes(attributes)
        else:
            writer.writerows(_csv_observable_rows(kind, attributes, indicator))
    _logger.info("docFactory.produce_csv: Exiting")
    return output.getvalue()


def _csv_observable_rows(kind: str, attributes: dict, indicator: _CSVIndicator) -> Iterator[tuple[str, ...]]:
    if kind == "file":
        yield indicator._row(attributes.get("md5", ""), "MD5", _csv_file_comment(attributes))
    elif kind == "netcon":
        yield from _csv_network_rows(attributes, indicator)
    elif kind == "email":
        yield from _csv_email_rows(attributes, indicator)
    elif kind == "registry":
        values = (
            attributes.get("hive", ""),
            attributes.get("key", ""),
            _registry_name(attributes),
            attributes.get("data", ""),
        )
        yield indicator._row("/".join(value[:500] for value in values), "REGKEY", "", "MALICIOUS_PROCESS")
    elif kind in {"link", "url"}:
        if "url" in attributes:
            comment = f'LINK_NAME="{attributes["name"]}"|EMBEDDED_LINK' if "name" in attributes else ""
            yield indicator._row(_defang(attributes["url"]), "URL", comment)
    elif kind in {"ipv4", "ipv6", "fqdn", "mutex", "ua"}:
        yield from _csv_simple_row(kind, attributes, indicator)
    else:
        raise ValueError("VALUE ERROR: Unrecognized detail [type] key found! " + kind)


def _csv_simple_row(kind: str, attributes: dict, indicator: _CSVIndicator) -> Iterator[tuple[str, ...]]:
    field, csv_type = {
        "ipv4": ("ip", "IPV4ADDR"),
        "ipv6": ("ipv6", "IPV6ADDR"),
        "fqdn": ("fqdn", "FQDN"),
        "mutex": ("mutex", "STRING"),
        "ua": ("useragent", "STRING"),
    }[kind]
    if field not in attributes:
        return
    value = attributes[field]
    comment = ""
    role = None
    if kind in {"ipv4", "ipv6", "fqdn"}:
        value = _defang(value)
        if kind != "fqdn" and attributes.get("spoofed") == "1":
            comment = "SPOOFED"
    else:
        value = value[:500]
        if kind == "ua":
            comment = "USER_AGENT_STRING"
        else:
            role = "MUTEX"
    yield indicator._row(value, csv_type, comment, role)


def _csv_file_comment(attributes: dict) -> str:
    parts = [
        label + ":" + attributes[key]
        for key, label in (
            ("filename", "FILENAME"),
            ("sha1", "SHA1"),
            ("sha256", "SHA256"),
            ("sha512", "SHA512"),
            ("ssdeep", "SSDEEP"),
        )
        if key in attributes
    ]
    if "size" in attributes:
        parts.append(("FILE_SIZE:" if parts else "SIZE: ") + attributes["size"])
    return "|".join(parts)


def _csv_network_rows(attributes: dict, indicator: _CSVIndicator) -> Iterator[tuple[str, ...]]:
    for address, prefix, label in (("source", "s", "SOURCE_IP"), ("destination", "d", "DESTINATION_IP")):
        if address not in attributes:
            continue
        protocol = attributes.get(prefix + "proto", "")
        if prefix + "proto" in attributes and prefix + "port" in attributes:
            protocol += ":" + attributes[prefix + "port"]
        if prefix == "s" and attributes.get("sspoofed") == "1":
            protocol += "|SPOOFED"
        yield indicator._row(_defang(attributes[address]), "IPV4ADDR", label + "|" + protocol)


def _csv_email_rows(attributes: dict, indicator: _CSVIndicator) -> Iterator[tuple[str, ...]]:
    if "sfrom" in attributes:
        spoofed = "SPOOFED" if attributes.get("sspoofed") == "1" else ""
        yield indicator._row(attributes["sfrom"], "EMAIL", spoofed, "EMAIL_SOURCE_ADDRESS")
    for field, role in (("subject", "SUBJECT"), ("xmailer", "X-MAILER"), ("msgid", "MESSAGE-ID")):
        if field in attributes:
            yield indicator._row(attributes[field][:500], "EMAIL", "", role)


def _report_tree(data, stix_type: str) -> tuple[Node, str]:
    root = Node()
    source = ""
    for item in data:
        if item.get("type") == "main":
            if "guid" in item:
                root.set_guid(item["guid"])
            root.set_type("main")
            if "attribs" in item:
                attributes = item["attribs"]
                if stix_type == "ais" and "org_source" in attributes:
                    source = "NONFED" if attributes["org_source"] == "NONFED" else "FED"
                root.set_attribs(attributes)
        elif "type" in item and "attribs" in item:
            child = Node(root)
            child.set_type(item["type"])
            prefix = "Indicator" if item["type"] == "indicator" else "Object"
            child.set_guid(f"CISA:{prefix}-{uuid.uuid4()}")
            child.set_attribs(item["attribs"])
    return root, source


def _add_ais_source(xml: str, source: str) -> str:
    """Add AIS source metadata while preserving namespaces, types and comments."""
    parser = etree.XMLParser(resolve_entities=False, no_network=True, remove_comments=False, strip_cdata=False)
    tree = etree.parse(io.BytesIO(xml.encode("utf-8")), parser)
    root = tree.getroot()
    header = root.find("stix:STIX_Header", _XML_NAMESPACES)
    if header is not None:
        header.addprevious(etree.Comment(f" SOURCE: {source} "))
        identity = header.find(".//marking:Information_Source/common:Identity", _XML_NAMESPACES)
        target = header.find("stix:Information_Source/common:Contributing_Sources/common:Source", _XML_NAMESPACES)
        if identity is not None and target is not None:
            # Only the CIQ identity created by AIS marking belongs in the source.
            type_name = identity.get(f"{{{_XML_NAMESPACES['xsi']}}}type", "")
            prefix, separator, local_name = type_name.partition(":")
            if (
                separator
                and identity.nsmap.get(prefix) == _XML_NAMESPACES["ciq"]
                and local_name == "CIQIdentity3.0InstanceType"
            ):
                target.insert(0, deepcopy(identity))
    return etree.tostring(tree, encoding="utf-8", xml_declaration=True).decode("utf-8")


def produce_xml(jlist, stix_type):
    """Build a STIX package, then serialize XML/AIS or the existing STIX JSON form."""
    _logger.info("docFactory.produce_xml: Entering")
    root, source = _report_tree(jlist, stix_type)
    try:
        output = root.deploy2(
            __version__,
            "xml" if stix_type == "json" else stix_type,
            output_format="json" if stix_type == "json" else "xml",
        )
    except ValueError as exc:
        raise ValueError(f"Value Error. Report contains values incompatible with STIX 1.1: {exc}") from exc
    _logger.info("docFactory.produce_xml: Exiting")
    return _add_ais_source(output, source) if stix_type == "ais" else output


def _wrap(sample, cols):
    """Wrap report text, including the legacy editor's encoded newline markers."""
    for marker in ("EOL_EOL_EOL_rEOL_EOL_EOL_n", "EOL_EOL_EOL_nEOL_EOL_EOL_r", "EOL_EOL_EOL_n", "EOL_EOL_EOL_r"):
        sample = sample.replace(marker, "\r\n")
    return "".join("\r\n".join(textwrap.wrap(line, width=cols)) + "\r\n" for line in sample.splitlines())


def _defang(url):
    """Keep the legacy display-only defanging used by CSV consumers."""
    return url.replace("http", "hxxp").replace(".", "[.]").replace(":", "[:]")
