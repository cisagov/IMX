import httpx
import pytest

from tests.conversion.contracts_test import _report_nodes

pytestmark = pytest.mark.e2e


@pytest.mark.parametrize("fmt", ["txt", "csv", "xml", "ais", "json"])
def test_conversion_formats_through_running_api(live_server_url: str, fmt: str):
    response = httpx.post(f"{live_server_url}/stix_1", json={"format": fmt, "data": _report_nodes()}, timeout=10)
    assert response.status_code == 200
    assert "X-Request-ID" in response.headers
    assert "192[.]0[.]2[.]1" in response.text if fmt == "csv" else "192.0.2.1" in response.text


def test_misp_conversion_roundtrip_through_running_api(live_server_url: str):
    attribute = {
        "uuid": "57cacfd5-3357-4d56-8f61-6debb22354d9",
        "type": "ip-dst",
        "value": "192.0.2.1",
        "category": "Network activity",
        "timestamp": "1720000000",
        "to_ids": True,
    }
    converted = httpx.post(f"{live_server_url}/misp-to-stix", json={"Attribute": attribute}, timeout=10)
    assert converted.status_code == 200
    assert converted.json()["type"] == "bundle"
    restored = httpx.post(
        f"{live_server_url}/stix-to-misp",
        json={"bundle": converted.json(), "title": "Roundtrip test", "producer": "IMX"},
        timeout=10,
    )
    assert restored.status_code == 200
    event = restored.json()
    attributes = event.get("Attribute", []) + [
        item for obj in event.get("Object", []) for item in obj.get("Attribute", [])
    ]
    assert any(item["value"] == "192.0.2.1" for item in attributes)
