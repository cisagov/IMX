"""Parse real converter output to check content, quoting and XML namespaces."""

import csv
import io
import json
from copy import deepcopy
from xml.etree import ElementTree

import pytest

from controllers.conversion import doc_factory
from tests.conversion.contracts_test import _report_nodes

pytestmark = pytest.mark.unit

_NS = {
    "stix": "http://stix.mitre.org/stix-1",
    "common": "http://stix.mitre.org/common-1",
    "marking": "http://data-marking.mitre.org/Marking-1",
    "xsi": "http://www.w3.org/2001/XMLSchema-instance",
}


def _csv_rows(nodes):
    return list(csv.reader(io.StringIO(doc_factory.produce_csv(nodes), newline="")))


def _indicator(**overrides):
    attributes = {
        "type": "C2",
        "phase": "Command and Control",
        "sighted": "2026-10-08",
        "tlp": "green",
        "fouo": "1",
        "desc": "Observed destination",
    }
    attributes.update(overrides)
    return {"type": "indicator", "attribs": attributes}


def test_csv_all_observable_types_have_eight_columns_and_expected_context():
    nodes = [
        {"type": "main", "attribs": {"patterns": ["T1000"]}},
        _indicator(),
        {"type": "fqdn", "attribs": {"fqdn": "example.org"}},
        {"type": "ipv4", "attribs": {"ip": "192.0.2.1", "spoofed": "1"}},
        {"type": "ipv6", "attribs": {"ipv6": "2001:db8::1"}},
        {"type": "mutex", "attribs": {"mutex": "Local\\report"}},
        {"type": "ua", "attribs": {"useragent": "Example-Agent"}},
        {"type": "link", "attribs": {"url": "https://example.org", "name": "Example"}},
        {"type": "file", "attribs": {"md5": "a" * 32, "filename": "report.exe", "sha256": "b" * 64, "size": "1024"}},
        {
            "type": "netcon",
            "attribs": {
                "source": "192.0.2.2",
                "sproto": "TCP",
                "sport": "80",
                "sspoofed": "1",
                "destination": "192.0.2.3",
                "dproto": "TCP",
                "dport": "443",
            },
        },
        {
            "type": "email",
            "attribs": {
                "sfrom": "reporter@example.org",
                "sspoofed": "1",
                "subject": "Report",
                "xmailer": "Mailer",
                "msgid": "id-1",
            },
        },
        {
            "type": "registry",
            "attribs": {"hive": "HKEY_LOCAL_MACHINE", "key": "Software\\Report", "rname": "Setting", "data": "on"},
        },
    ]
    rows = _csv_rows(nodes)
    assert all(len(row) == 8 for row in rows)
    assert rows[0] == [
        "INDICATOR_VALUE",
        "TYPE",
        "COMMENT",
        "ROLE",
        "ATTACK_PHASE",
        "OBSERVED_DATE",
        "HANDLING",
        "DESCRIPTION",
    ]
    assert rows[1] == ["T1000", "ATT&CK Technique", "", "Behavior / TTP", "", "", "", ""]
    expected_observables = [
        ["example[.]org", "FQDN", "", "C2"],
        ["192[.]0[.]2[.]1", "IPV4ADDR", "SPOOFED", "C2"],
        ["2001[:]db8[:][:]1", "IPV6ADDR", "", "C2"],
        ["Local\\report", "STRING", "", "MUTEX"],
        ["Example-Agent", "STRING", "USER_AGENT_STRING", "C2"],
        ["hxxps[:]//example[.]org", "URL", 'LINK_NAME="Example"|EMBEDDED_LINK', "C2"],
        ["a" * 32, "MD5", "FILENAME:report.exe|SHA256:" + "b" * 64 + "|FILE_SIZE:1024", "C2"],
        ["192[.]0[.]2[.]2", "IPV4ADDR", "SOURCE_IP|TCP:80|SPOOFED", "C2"],
        ["192[.]0[.]2[.]3", "IPV4ADDR", "DESTINATION_IP|TCP:443", "C2"],
        ["reporter@example.org", "EMAIL", "SPOOFED", "EMAIL_SOURCE_ADDRESS"],
        ["Report", "EMAIL", "", "SUBJECT"],
        ["Mailer", "EMAIL", "", "X-MAILER"],
        ["id-1", "EMAIL", "", "MESSAGE-ID"],
        ["HKEY_LOCAL_MACHINE/Software\\Report/Setting/on", "REGKEY", "", "MALICIOUS_PROCESS"],
    ]
    assert [row[:4] for row in rows[2:]] == expected_observables
    assert all(row[4:] == ["C2", "2026-10-08", "TLP:GREEN FOUO", "Observed destination"] for row in rows[2:])


@pytest.mark.parametrize("special", ["one,two", 'one"two', "one\ntwo", "one\r\ntwo"])
def test_csv_preserves_delimiters_quotes_and_newlines_in_every_column(special):
    rows = _csv_rows(
        [
            {"type": "main", "attribs": {"patterns": [special]}},
            _indicator(type=special, phase=special, sighted=special, tlp=special, desc=special),
            {"type": "link", "attribs": {"url": "https://example.org/" + special, "name": special}},
            {"type": "email", "attribs": {"subject": special}},
            {"type": "mutex", "attribs": {"mutex": special}},
            {"type": "ua", "attribs": {"useragent": special}},
            {"type": "file", "attribs": {"filename": special}},
        ]
    )
    assert all(len(row) == 8 for row in rows)
    assert rows[1][0] == special
    assert rows[2][0] == "hxxps[:]//example[.]org/" + special
    assert rows[2][2] == f'LINK_NAME="{special}"|EMBEDDED_LINK'
    assert rows[2][3:] == [special.upper(), special.upper(), special, "TLP:" + special[:8].upper() + " FOUO", special]
    assert rows[3][0] == rows[4][0] == rows[5][0] == special
    assert rows[6][2] == "FILENAME:" + special
    assert all(row[-1] == special for row in rows[2:])


def test_csv_indicator_context_resets_and_legacy_lengths_are_preserved():
    rows = _csv_rows(
        [
            _indicator(type="x" * 101, phase="p" * 51, sighted="d" * 101, tlp="t" * 9, desc="q" * 5001),
            {"type": "email", "attribs": {"subject": "s" * 501}},
            {"type": "indicator", "attribs": {}},
            {"type": "ipv4", "attribs": {"ip": "192.0.2.5"}},
        ]
    )
    assert rows[1][0] == "s" * 500
    assert rows[1][4:] == ["P" * 50, "d" * 100, "TLP:" + "T" * 8 + " FOUO", "q" * 5000]
    assert rows[2] == ["192[.]0[.]2[.]5", "IPV4ADDR", "", "", "", "", "TLP: ", ""]


@pytest.mark.parametrize(
    "name_fields, expected",
    [
        ({"rname": 'Registry,"Name"'}, 'Registry,"Name"'),
        ({"name": "LegacyName"}, "LegacyName"),
        ({"rname": "ActualValue", "name": "OtherLabel"}, "ActualValue"),
    ],
)
def test_registry_value_name_survives_text_and_csv_serialization(name_fields, expected):
    nodes = [{"type": "registry", "attribs": {"hive": "HKLM", "key": "Software\\Report", **name_fields, "data": "on"}}]
    assert f"  Registry: HKLM\\Software\\Report\\{expected} = on\r\n" in doc_factory.produce_doc(nodes)
    assert _csv_rows(nodes)[1][0] == f"HKLM/Software\\Report/{expected}/on"


def test_text_indicators_apply_to_following_nodes_and_preserve_field_order():
    nodes = [
        _indicator(desc="First reportEOL_EOL_EOL_nSecond line"),
        {"type": "file", "attribs": {"filename": "first.exe", "size": "1024", "md5": "a" * 32}},
        {"type": "indicator", "attribs": {"desc": "New report"}},
        {"type": "ipv4", "attribs": {"ip": "192.0.2.4", "spoofed": "1"}},
    ]
    text = doc_factory.produce_doc(nodes)
    assert text.index("Filename: first.exe") < text.index("Size: 1024") < text.index("MD5:")
    assert "  Notes: First report\r\nSecond line\r\n" in text
    last = text[text.index("IPv4 Address:") :]
    assert "IPv4 Address: 192.0.2.4 [spoofed]" in last
    assert "New report" in last
    assert "Kill Chain Phase" not in last
    assert "Sighted:" not in last


def test_ais_output_preserves_identity_namespaces_comments_and_special_text():
    nodes = _report_nodes()
    nodes[0]["attribs"]["org_name"] = 'Example & <Research> "Group"'
    nodes[0]["attribs"]["doctitle"] = "Report & <Evidence>"
    output = doc_factory.produce_xml(nodes, "ais")
    parser = ElementTree.XMLParser(target=ElementTree.TreeBuilder(insert_comments=True))
    root = ElementTree.fromstring(output, parser=parser)
    header = root.find("stix:STIX_Header", _NS)
    assert header is not None
    header_index = list(root).index(header)
    assert root[header_index - 1].tag is ElementTree.Comment
    assert root[header_index - 1].text == " SOURCE: NONFED "
    assert "<!-- Generated by IMX on " in output
    assert header.findtext("stix:Title", namespaces=_NS) == "Report & <Evidence>"
    marking_identity = header.find(".//marking:Information_Source/common:Identity", _NS)
    source_identity = header.find(
        "stix:Information_Source/common:Contributing_Sources/common:Source/common:Identity", _NS
    )
    assert marking_identity is not None and source_identity is not None
    assert ElementTree.tostring(marking_identity) == ElementTree.tostring(source_identity)
    assert 'Example & <Research> "Group"' in "".join(source_identity.itertext())
    # iterparse returns (event, (prefix, URI)); inspect each QName-valued xsi:type.
    namespaces = {prefix: uri for _, (prefix, uri) in ElementTree.iterparse(io.StringIO(output), events=("start-ns",))}
    for element in root.iter():
        type_name = element.get(f"{{{_NS['xsi']}}}type")
        if type_name and ":" in type_name:
            prefix, _ = type_name.split(":", 1)
            assert prefix in namespaces
    assert namespaces["stix-ciqidentity"] == "http://stix.mitre.org/extensions/Identity#CIQIdentity3.0-1"
    assert "192.0.2.1" in output


def test_ais_source_update_handles_alternate_prefixes_and_existing_comments():
    # Begin with real STIX-library XML, then vary only namespace aliases and comments.
    nodes = _report_nodes()
    root, source = doc_factory._report_tree(nodes, "ais")
    native_xml = root.deploy2(None, "ais")
    native_xml = native_xml.replace("stixCommon", "common").replace("stix-ciqidentity", "ciq")
    native_xml = native_xml.replace("xmlns:stix=", "xmlns:s=").replace("<stix:", "<s:").replace("</stix:", "</s:")
    native_xml = native_xml.replace("<s:STIX_Header>", "<s:STIX_Header><!-- preserved comment --><!---->")
    output = doc_factory._add_ais_source(native_xml, source)
    parsed = ElementTree.fromstring(output)
    identities = parsed.findall(".//common:Identity", _NS)
    assert len(identities) == 2
    assert all(identity.get(f"{{{_NS['xsi']}}}type") == "ciq:CIQIdentity3.0InstanceType" for identity in identities)
    assert "<!-- preserved comment -->" in output
    assert "<!-- Generated by IMX on " in output
    assert "<!-- SOURCE: NONFED -->" in output
    assert 'xmlns:ciq="http://stix.mitre.org/extensions/Identity#CIQIdentity3.0-1"' in output


def test_xml_json_and_ais_public_converters_keep_existing_package_content():
    nodes = _report_nodes()
    original = deepcopy(nodes)
    xml = ElementTree.fromstring(doc_factory.produce_xml(nodes, "xml"))
    assert xml.tag == f"{{{_NS['stix']}}}STIX_Package"
    package = json.loads(doc_factory.produce_xml(nodes, "json"))
    assert package["id"] == "TEST-001"
    assert package["version"] == "1.2"
    assert "192.0.2.1" in json.dumps(package)
    assert nodes == original


@pytest.mark.parametrize("producer", [doc_factory.produce_doc, doc_factory.produce_csv])
@pytest.mark.parametrize("nodes", [[{"type": "unknown", "attribs": {}}], [{"type": "file"}], [{"attribs": {}}]])
def test_text_and_csv_reject_unsupported_or_incomplete_items(producer, nodes):
    with pytest.raises(ValueError):
        producer(nodes)
