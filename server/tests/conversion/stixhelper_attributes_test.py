"""Report import and address-builder contracts for the legacy STIX helper."""

import pytest
from cybox.core import Object
from cybox.objects.address_object import Address
from cybox.objects.domain_name_object import DomainName
from cybox.objects.email_message_object import EmailMessage
from cybox.objects.file_object import File
from cybox.objects.http_session_object import HTTPSession
from cybox.objects.link_object import Link
from cybox.objects.mutex_object import Mutex
from cybox.objects.network_connection_object import NetworkConnection
from cybox.objects.uri_object import URI
from cybox.objects.win_registry_key_object import WinRegistryKey

from controllers.conversion.STIXHelper import STIXHelper

pytestmark = pytest.mark.unit


@pytest.mark.parametrize(
    ("object_type", "properties", "expected"),
    [
        (
            File,
            {
                "file_name": {"value": "sample.exe", "condition": "Equals"},
                "file_path": "/tmp",
                "size_in_bytes": 0,
                "hashes": [
                    {"type": "MD5", "simple_hash_value": "a" * 32},
                    {"type": "SSDEEP", "fuzzy_hash_value": "3:abc:def"},
                ],
            },
            {
                "which": "file",
                "filename": "sample.exe",
                "path": "/tmp",
                "size": 0,
                "md5": "a" * 32,
                "ssdeep": "3:abc:def",
            },
        ),
        (
            URI,
            {"value": "https://example.com/value", "type": "URL"},
            {"which": "url", "url": "https://example.com/value"},
        ),
        (
            Link,
            {
                "value": {"value": "https://example.com/path", "condition": "Equals"},
                "url_label": "Label",
                "type": "URL",
            },
            {"which": "link", "url": "https://example.com/path", "name": "Label"},
        ),
        (DomainName, {"value": "example.com", "type": "FQDN"}, {"which": "fqdn", "fqdn": "example.com"}),
        # Imported Address objects retain the existing report classification.
        (
            Address,
            {"address_value": "2001:db8::1", "category": "ipv6-addr", "is_spoofed": False},
            {"which": "ipv4", "ip": "2001:db8::1", "spoofed": False},
        ),
        (Mutex, {"name": "guard"}, {"which": "mutex", "mutex": "guard"}),
        (
            WinRegistryKey,
            {
                "hive": "HKEY_LOCAL_MACHINE",
                "key": "Software\\Example",
                "values": [{"name": "first", "data": "one"}, {"name": "last", "data": "two"}],
            },
            {
                "which": "registry",
                "hive": "HKEY_LOCAL_MACHINE",
                "key": "Software\\Example",
                "name": "last",
                "data": "two",
            },
        ),
        (
            NetworkConnection,
            {
                "source_socket_address": {
                    "ip_address": {"address_value": {"value": "192.0.2.1", "condition": "Equals"}, "is_spoofed": True},
                    "port": {"port_value": 0, "layer4_protocol": {"value": "TCP", "condition": "Equals"}},
                },
                "destination_socket_address": {
                    "ip_address": {"address_value": "198.51.100.2", "is_spoofed": False},
                    "port": {"port_value": {"value": 443, "condition": "Equals"}, "layer4_protocol": "TCP"},
                },
            },
            {
                "which": "netcon",
                "source": "192.0.2.1",
                "sspoofed": True,
                "sport": 0,
                "sproto": "TCP",
                "destination": "198.51.100.2",
                "dport": 443,
                "dproto": "TCP",
            },
        ),
        (
            HTTPSession,
            {
                "http_request_response": [
                    {"http_client_request": {"http_request_header": {"parsed_header": {"user_agent": "first"}}}},
                    {"http_client_request": {"http_request_header": {"parsed_header": {"user_agent": "last"}}}},
                ]
            },
            {"which": "ua", "useragent": "last"},
        ),
    ],
)
def test_imported_observable_attributes_preserve_report_fields(object_type, properties, expected):
    observable = object_type.from_dict(properties)
    original = observable.to_dict()

    assert STIXHelper("xml").get_attributes(observable) == expected
    assert observable.to_dict() == original


@pytest.mark.parametrize(
    ("object_type", "expected"),
    [
        (File, {"which": "file"}),
        (EmailMessage, {"which": "email"}),
        (URI, {"which": "url"}),
        (Link, {"which": "link"}),
        (DomainName, {"which": "fqdn"}),
        (Address, {"which": "ipv4", "spoofed": False}),
        (Mutex, {"which": "mutex"}),
        (WinRegistryKey, {"which": "registry"}),
        (NetworkConnection, {"which": "netcon"}),
        (HTTPSession, {"which": "ua"}),
    ],
)
def test_empty_observables_keep_type_without_inventing_fields(object_type, expected):
    assert STIXHelper("xml").get_attributes(object_type()) == expected


def test_email_attributes_preserve_sender_headers_and_reference_order():
    helper = STIXHelper("xml")
    indicator = helper.create_indicator({"desc": "Mail", "type": "Malicious E-mail"}, "CISA:Indicator-mail", "xml")
    email = helper.create_email(
        {
            "sfrom": "sender@example.com",
            "sspoofed": "true",
            "subject": "Subject",
            "xmailer": "mailer",
            "msgid": "message",
            "attachments": ["file-one", "file-two"],
            "links": ["url-one"],
        },
        indicator,
        "CISA:Object-mail",
        "xml",
    )
    assert helper.get_attributes(email) == {
        "which": "email",
        "subject": "Subject",
        "xmailer": "mailer",
        "msgid": "message",
        "sfrom": "sender@example.com",
        "sspoofed": True,
        "attachments": ["file-one", "file-two"],
        "links": ["url-one"],
    }


@pytest.mark.parametrize("identifier", ["CISA:Indicator-one", "Indicator-one", ":Indicator-one"])
def test_indicator_metadata_and_namespace_handling(identifier):
    helper = STIXHelper("xml")
    indicator = helper.create_indicator({"desc": "Observed host", "type": "C2"}, identifier, "xml")
    helper.create_ipv4({"ip": "192.0.2.1"}, indicator, "CISA:Object-ip", "xml")
    assert helper.get_attributes(indicator) == {
        "which": "indicator",
        "desc": "Observed host",
        "type": "C2",
        "id": identifier.removeprefix("CISA:"),
    }


def test_unknown_object_keeps_identifier_and_none_has_no_attributes():
    helper = STIXHelper("xml")
    assert helper.get_attributes(Object(id_="CISA:Object-one")) == {"id": "Object-one"}
    assert helper.get_attributes(None) == {}


@pytest.mark.parametrize(("version", "value_key", "address"), [(4, "ip", "192.0.2.1"), (6, "ipv6", "2001:db8::1")])
@pytest.mark.parametrize(("spoofed", "expected_spoofed"), [(True, True), ("1", True), (False, False), ("true", False)])
def test_address_builders_preserve_category_spoofing_and_observable_id(
    version, value_key, address, spoofed, expected_spoofed
):
    helper = STIXHelper("xml")
    parent = helper.create_indicator({"desc": "Address", "type": "C2"}, "CISA:Indicator-address", "xml")
    node = getattr(helper, f"create_ipv{version}")(
        {value_key: address, "spoofed": spoofed}, parent, "CISA:Object-address", "xml"
    )
    assert node.to_dict() == {
        "address_value": {"value": address, "condition": "Equals"},
        "category": f"ipv{version}-addr",
        "is_spoofed": expected_spoofed,
        "xsi:type": "AddressObjectType",
    }
    assert parent.title == f"Malicious IPv{version} Indicator"
    assert parent.observable.object_.id_ == "CISA:Object-address"
    assert parent.observable.object_.properties is node


@pytest.mark.parametrize("version", [4, 6])
@pytest.mark.parametrize("update", [False, True])
def test_address_relationships_are_attached_only_for_new_objects(version, update):
    helper = STIXHelper("xml")
    parent = File()
    value_key = "ip" if version == 4 else "ipv6"
    address = "192.0.2.1" if version == 4 else "2001:db8::1"
    node = getattr(helper, f"create_ipv{version}")(
        {value_key: address, "related": "Connected_To"}, parent, "CISA:Object-address", "ais", update=update
    )
    related = parent.parent.related_objects
    assert len(related) == (0 if update else 1)
    if not update:
        assert related[0].properties is node
        assert related[0].relationship.value == "Connected_To"


@pytest.mark.parametrize("version", [4, 6])
def test_address_update_preserves_existing_parent_observable(version):
    helper = STIXHelper("ais")
    parent = helper.create_indicator({"desc": "Address", "type": "C2"}, "CISA:Indicator-address", "ais")
    parent.title = "Original title"
    value_key = "ip" if version == 4 else "ipv6"
    builder = getattr(helper, f"create_ipv{version}")
    existing = builder({value_key: "192.0.2.1" if version == 4 else "2001:db8::1"}, parent, "CISA:Object-old", "ais")
    replacement = builder({}, parent, "CISA:Object-new", "ais", update=True)
    assert parent.observable.object_.properties is existing
    assert parent.title == "Original title"
    assert replacement.to_dict() == {"is_spoofed": False, "xsi:type": "AddressObjectType"}
