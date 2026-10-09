"""Exercise the conversion API, including form and malformed input paths."""

import pytest

from endpoints import stix_one as routes

pytestmark = pytest.mark.integration


@pytest.mark.parametrize(
    "fmt, producer, output, mimetype",
    [
        ("txt", "produce_doc", "converted text", "text/plain"),
        ("csv", "produce_csv", "converted,csv", "text/csv"),
        ("xml", "produce_xml", "<converted/>", "application/xml"),
        ("ais", "produce_xml", "<converted/>", "application/xml"),
        ("json", "produce_xml", '{"converted": true}', "application/json"),
    ],
)
def test_conversion_dispatch(client, monkeypatch, fmt, producer, output, mimetype):
    calls = []

    def convert(data, *args):
        calls.append((data, args))
        return output

    monkeypatch.setattr(routes, producer, convert)
    response = client.post("/stix_1", json={"format": fmt, "data": [{"type": "main", "attribs": {}}]})
    assert response.status_code == 200
    assert response.headers["content-type"].startswith(mimetype)
    assert response.text == output
    assert calls == [
        (
            [{"type": "main", "attribs": {}}],
            (fmt,) if producer == "produce_xml" else (),
        )
    ]


@pytest.mark.parametrize(
    "source",
    [
        {"format": "invalid", "data": []},
        {"data": []},
        {"format": "txt"},
        {"format": "txt", "data": "not a list"},
        [],
    ],
)
def test_invalid_json(client, source):
    assert client.post("/stix_1", json=source).status_code == 400


@pytest.mark.parametrize(
    "source",
    [
        {"format": "txt"},
        {"format": "txt", "data": "{malformed"},
    ],
)
def test_invalid_form_data(client, source):
    assert client.post("/stix_1", data=source).status_code == 400


def test_form_conversion(client):
    response = client.post("/stix_1", data={"format": "csv", "data": "[]"})
    assert response.status_code == 200
    assert response.text.startswith("INDICATOR_VALUE,TYPE,")


def test_text_conversion_wraps_overview(client):
    response = client.post(
        "/stix_1",
        json={
            "format": "txt",
            "data": [
                {
                    "type": "main",
                    "attribs": {
                        "doctitle": "Example",
                        "docid": "TEST-001",
                        "produced": "2026-10-02",
                        "tlp": "GREEN",
                        "overview": "An overview of observed behavior.",
                    },
                }
            ],
        },
    )
    assert response.status_code == 200
    assert "An overview of observed behavior." in response.text


def test_json_conversion_returns_stix_json(client):
    response = client.post("/stix_1", json={"format": "json", "data": []})
    assert response.status_code == 200
    assert response.headers["content-type"].startswith("application/json")
    document = response.json()
    assert document["version"] == "1.2"
    assert "id" in document


@pytest.mark.parametrize("fmt", ["txt", "csv", "xml", "ais", "json"])
def test_malformed_conversion_item_is_client_error(client, fmt):
    response = client.post("/stix_1", json={"format": fmt, "data": ["invalid"]})
    assert response.status_code == 400


def test_structured_json_media_type(client):
    response = client.post(
        "/stix_1",
        content='{"format": "json", "data": []}',
        headers={"content-type": "application/stix+json"},
    )
    assert response.status_code == 200
    assert response.json()["version"] == "1.2"
