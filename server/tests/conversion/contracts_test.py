import json
import logging
from xml.etree import ElementTree

import pytest
from fastapi.testclient import TestClient

from main import create_app
from startup.env import Settings

pytestmark = pytest.mark.integration


def _report_nodes() -> list[dict]:
    return [
        {
            "type": "main",
            "attribs": {
                "docid": "TEST-001",
                "doctitle": "Conversion report",
                "produced": "2026-10-08T12:00:00",
                "overview": "Observed an IPv4 indicator.",
                "tlp": "GREEN",
                "consent": "EVERYONE",
                "org_name": "Example",
                "org_country": "US",
                "org_admin": "US-DC",
                "org_sector": "Government Facilities Sector",
                "org_source": "NONFED",
                "proprietary": "true",
            },
        },
        {"type": "indicator", "attribs": {"type": "C2", "desc": "Observed destination", "tlp": "GREEN"}},
        {"type": "ipv4", "attribs": {"ip": "192.0.2.1"}},
    ]


@pytest.mark.parametrize(
    ("fmt", "media_type"),
    [
        ("txt", "text/plain"),
        ("csv", "text/csv"),
        ("xml", "application/xml"),
        ("ais", "application/xml"),
        ("json", "application/json"),
    ],
)
def test_all_formats_convert_real_report_data(client: TestClient, fmt: str, media_type: str):
    response = client.post("/stix_1", json={"format": fmt, "data": _report_nodes()})
    assert response.status_code == 200
    assert response.headers["content-type"].startswith(media_type)
    if fmt in {"xml", "ais"}:
        document = ElementTree.fromstring(response.text)
        assert document.tag.endswith("STIX_Package")
        assert "192.0.2.1" in response.text
        if fmt == "ais":
            assert "AISMarkingStructure" in response.text
            assert "SOURCE: NONFED" in response.text
    elif fmt == "json":
        assert response.json()["version"] == "1.2"
        assert "192.0.2.1" in response.text
    elif fmt == "csv":
        assert "192[.]0[.]2[.]1" in response.text
    else:
        assert "IPv4 Address: 192.0.2.1" in response.text


@pytest.mark.parametrize("path", ["/stix_1", "/misp-to-stix", "/stix-to-misp"])
def test_converter_routes_require_existing_authentication(basic_client: TestClient, path: str):
    assert basic_client.post(path, json={}).status_code == 401
    # Authenticated invalid input reaches conversion validation.
    response = basic_client.post(path, json={}, auth=("testadmin", "testpass"))
    assert response.status_code == 400
    error = response.json()
    assert error["error"] == "HTTPException"
    assert error["status_code"] == 400
    assert error["request_id"] == response.headers["X-Request-ID"]


def test_conversion_uses_existing_request_logging(client: TestClient, caplog):
    with caplog.at_level(logging.INFO, logger="imx.console"):
        response = client.post("/stix_1", json={"format": "csv", "data": []}, headers={"X-Request-ID": "convert-test"})
    assert response.status_code == 200
    assert response.headers["X-Request-ID"] == "convert-test"
    assert any(
        "convert-test" in record.message and "POST /stix_1 -> 200" in record.message for record in caplog.records
    )


def test_multipart_form_converts_without_conflicting_size_limits(client: TestClient):
    response = client.post("/stix_1", files={"format": (None, "csv"), "data": (None, json.dumps(_report_nodes()))})
    assert response.status_code == 200
    assert "192[.]0[.]2[.]1" in response.text


def test_multipart_part_uses_configured_server_upload_limit(none_settings: Settings):
    # The server permits multipart bodies above Starlette's default 1 MiB part cap.
    content = " " * 1_048_577 + "[]"
    settings = none_settings.model_copy(update={"max_upload_size": 2_097_152})
    with TestClient(create_app(settings)) as client:
        response = client.post("/stix_1", files={"format": (None, "csv"), "data": (None, content)})
    assert response.status_code == 200
    assert response.text.startswith("INDICATOR_VALUE,TYPE,")


@pytest.mark.parametrize("media_type", ["application/json", "application/stix+json"])
@pytest.mark.parametrize("streamed", [False, True])
def test_conversion_json_size_limit_applies_to_whole_body(none_settings: Settings, media_type: str, streamed: bool):
    settings = none_settings.model_copy(update={"max_json_size": 20, "max_request_size": 1_000})
    content = b'{"format":"csv","data":[]}'
    with TestClient(create_app(settings)) as client:
        response = client.post(
            "/stix_1",
            content=iter([content[:10], content[10:]]) if streamed else content,
            headers={"Content-Type": media_type},
        )
    assert response.status_code == 413
    assert response.json()["request_id"] == response.headers["X-Request-ID"]


def test_conversion_multipart_rejects_oversized_body(none_settings: Settings):
    settings = none_settings.model_copy(update={"max_upload_size": 100})
    with TestClient(create_app(settings)) as client:
        response = client.post("/stix_1", files={"format": (None, "csv"), "data": (None, "[]")})
    assert response.status_code == 413
    assert response.json()["error"] == "PayloadTooLarge"


def test_real_misp_event_roundtrip_uses_internal_parser(client: TestClient):
    source = {
        "Event": {
            "uuid": "8c21ecbd-8022-4fc2-9c79-63d5a417da9b",
            "info": "Native MISP event",
            "timestamp": "1720000000",
            "published": False,
            "Orgc": {"name": "Example", "uuid": "5105e7b8-5f9c-44e7-a859-9e3aa93d2e23"},
            "Attribute": [
                {
                    "uuid": "57cacfd5-3357-4d56-8f61-6debb22354d9",
                    "type": "ip-dst",
                    "value": "192.0.2.8",
                    "category": "Network activity",
                    "timestamp": "1720000000",
                    "to_ids": True,
                }
            ],
        }
    }
    converted = client.post("/misp-to-stix", json=source)
    assert converted.status_code == 200
    bundle = converted.json()
    assert any('misp:tool="MISP-STIX-Converter"' in obj.get("labels", []) for obj in bundle["objects"])
    restored = client.post("/stix-to-misp", json={"bundle": bundle, "title": "Restored event", "producer": "IMX"})
    assert restored.status_code == 200
    event = restored.json()
    assert any(attribute["value"] == "192.0.2.8" for attribute in event["Attribute"])
