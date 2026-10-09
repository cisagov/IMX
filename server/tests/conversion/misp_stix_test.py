"""MISP input validation must return client errors, not internal exceptions."""

import pytest

pytestmark = pytest.mark.integration


@pytest.mark.parametrize("source", [None, [], {}, {"Object": {}}, {"Galaxy": {}}])
def test_misp_to_stix_rejects_unsupported_source(client, source):
    response = client.post("/misp-to-stix", json=source)
    # Missing JSON media type remains an unsupported-media response.
    assert response.status_code == (415 if source is None else 400)


@pytest.mark.parametrize(
    "source, missing",
    [
        ({}, "Missing JSON Body"),
        ({"title": "example"}, "Missing Bundle"),
        ({"bundle": {}}, "Missing Title"),
        ({"bundle": {}, "title": "example"}, "Missing Producer"),
    ],
)
def test_stix_to_misp_rejects_missing_fields(client, source, missing):
    response = client.post("/stix-to-misp", json=source)
    assert response.status_code == 400
    assert missing in response.json()["message"]


def test_misp_attribute_roundtrip_returns_json(client):
    attribute = {
        "uuid": "57cacfd5-3357-4d56-8f61-6debb22354d9",
        "type": "ip-dst",
        "value": "192.0.2.1",
        "category": "Network activity",
        "timestamp": "1720000000",
        "to_ids": True,
    }
    converted = client.post("/misp-to-stix", json={"Attribute": attribute})
    assert converted.status_code == 200
    assert converted.headers["content-type"] == "application/json"
    bundle = converted.json()
    assert bundle["type"] == "bundle"
    assert any(obj.get("value") == "192.0.2.1" for obj in bundle["objects"])

    restored = client.post(
        "/stix-to-misp",
        json={"bundle": bundle, "title": "Roundtrip test", "producer": "IMX"},
    )
    assert restored.status_code == 200
    assert restored.headers["content-type"] == "application/json"
    event = restored.json()
    attributes = event.get("Attribute", []) + [
        item for obj in event.get("Object", []) for item in obj.get("Attribute", [])
    ]
    assert any(item["value"] == "192.0.2.1" for item in attributes)


def test_misp_origin_marker_selects_internal_parser(monkeypatch):
    from controllers.conversion import misp_stix

    class Parser:
        misp_event = None

        def load_stix_bundle(self, bundle):
            self.misp_event = self

        def parse_stix_bundle(self, **kwargs):
            return None

        def to_json(self, **kwargs):
            return '{"internal": true}'

    monkeypatch.setattr(misp_stix, "InternalSTIX2toMISPParser", Parser)
    monkeypatch.setattr(misp_stix, "parse", lambda bundle, **kwargs: bundle)
    output = misp_stix.convert_stix(
        {
            "bundle": {"objects": [{"labels": ['misp:tool="MISP-STIX-Converter"']}]},
            "title": "Example",
            "producer": "IMX",
        }
    )
    assert output == '{"internal": true}'
