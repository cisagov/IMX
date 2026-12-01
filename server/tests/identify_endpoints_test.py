"""Exercise the existing browser contracts through the real extraction stack."""

import io
import json
from zipfile import ZipFile

import pytest
from fastapi.testclient import TestClient
from pypdf import PdfWriter
from pypdf.generic import DecodedStreamObject, DictionaryObject, NameObject
from stix2 import parse

from main import create_app
from startup.env import Settings

pytestmark = pytest.mark.integration


def _pdf_document(password: str | None = None) -> bytes:
    writer = PdfWriter()
    page = writer.add_blank_page(width=300, height=300)
    font = DictionaryObject(
        {
            NameObject("/Type"): NameObject("/Font"),
            NameObject("/Subtype"): NameObject("/Type1"),
            NameObject("/BaseFont"): NameObject("/Helvetica"),
        }
    )
    page[NameObject("/Resources")] = DictionaryObject(
        {NameObject("/Font"): DictionaryObject({NameObject("/F1"): font})}
    )
    stream = DecodedStreamObject()
    stream.set_data(b"BT /F1 12 Tf 20 200 Td (Observed 192.0.2.20) Tj ET")
    page[NameObject("/Contents")] = stream
    if password is not None:
        writer.encrypt(password, algorithm="AES-256")
    result = io.BytesIO()
    writer.write(result)
    return result.getvalue()


@pytest.mark.parametrize("path", ["/identify-stix", "/identify-stix-vt"])
def test_plaintext_returns_valid_stix_objects(client: TestClient, path: str):
    response = client.post(path, json={"text": "Found 192[.]0[.]2[.]8 and " + "a" * 128})
    assert response.status_code == 200
    objects = response.json()["objects"]
    assert any(obj.get("value") == "192.0.2.8" for obj in objects)
    assert any(obj.get("hashes", {}).get("SHA-512") == "a" * 128 for obj in objects)
    for obj in objects:
        assert parse(obj, version="2.1").spec_version == "2.1"


def test_full_patterns_survive_json_and_return_indicators(client: TestClient):
    pattern = "[url:value = 'https://example.org/path?a=1&b=2']"
    response = client.post("/identify-stix", json={"text": "Detection: " + pattern})
    assert response.status_code == 200
    assert any(obj.get("pattern") == pattern for obj in response.json()["objects"])


@pytest.mark.parametrize("text", ["", "Ordinary prose with no observables."])
def test_no_matches_is_an_empty_success(client: TestClient, text: str):
    assert client.post("/identify-stix", json={"text": text}).json() == {"objects": []}


@pytest.mark.parametrize("body", [[], None, {}, {"text": None}, {"text": 4}, {"text": ["192.0.2.1"]}])
def test_invalid_input_returns_api_error_envelope(client: TestClient, body):
    response = client.post("/identify-stix", content=json.dumps(body), headers={"Content-Type": "application/json"})
    assert response.status_code == 400
    assert response.json()["request_id"] == response.headers["X-Request-ID"]


def test_bad_json_and_wrong_media_type(client: TestClient):
    assert client.post("/identify-stix", content="{", headers={"Content-Type": "application/json"}).status_code == 400
    assert client.post("/identify-stix", content="192.0.2.1").status_code == 415


@pytest.mark.parametrize("path", ["/identify-stix", "/identify-stix-vt"])
def test_text_authentication(basic_client: TestClient, path: str):
    assert basic_client.post(path, json={"text": "192.0.2.1"}).status_code == 401
    assert basic_client.post(path, json={"text": "192.0.2.1"}, auth=("testadmin", "testpass")).status_code == 200


def test_file_authentication(basic_client: TestClient):
    response = basic_client.put("/identify-stix-file/test.txt", files={"file": ("test.txt", b"192.0.2.1")})
    assert response.status_code == 401


def test_browser_multipart_upload_decodes_office_document(client: TestClient):
    document = io.BytesIO()
    with ZipFile(document, "w") as archive:
        archive.writestr(
            "[Content_Types].xml", '<Types xmlns="http://schemas.openxmlformats.org/package/2006/content-types"/>'
        )
        archive.writestr(
            "word/document.xml",
            '<w:document xmlns:w="http://schemas.openxmlformats.org/wordprocessingml/2006/main">'
            "<w:body><w:p><w:r><w:t>192.0.</w:t></w:r><w:r><w:t>2.10</w:t></w:r></w:p></w:body></w:document>",
        )
    response = client.put(
        "/identify-stix-file/report%20%231.docx",
        files={"file": ("report #1.docx", document.getvalue(), "application/octet-stream")},
    )
    assert response.status_code == 200
    assert any(obj.get("value") == "192.0.2.10" for obj in response.json()["objects"])


def test_password_protected_pdf(client: TestClient):
    document = _pdf_document("correct password")
    for password in [None, "wrong password"]:
        response = client.put(
            "/identify-stix-file/report.pdf",
            files={"file": ("report.pdf", document, "application/pdf")},
            data={"password": password} if password is not None else {},
        )
        assert response.status_code == 400
        assert "password" in response.json()["message"].lower()
    response = client.put(
        "/identify-stix-file/report.pdf",
        files={"file": ("report.pdf", document, "application/pdf")},
        data={"password": "correct password"},
    )
    assert response.status_code == 200
    assert any(obj.get("value") == "192.0.2.20" for obj in response.json()["objects"])


def test_invalid_uploads(client: TestClient):
    assert client.put("/identify-stix-file/report.pdf", content=b"bad").status_code == 415
    assert client.put("/identify-stix-file/report.pdf", files={"file": (None, "not a file")}).status_code == 400
    assert client.put("/identify-stix-file/report.pdf", files={"file": ("report.pdf", b"not a pdf")}).status_code == 400
    assert (
        client.put("/identify-stix-file/program.exe", files={"file": ("program.exe", b"MZbinary")}).status_code == 415
    )


@pytest.mark.parametrize("streamed", [False, True])
def test_json_size_limit(none_settings: Settings, streamed: bool):
    settings = none_settings.model_copy(update={"max_identify_json_size": 20})
    body = b'{"text": "192.0.2.1 192.0.2.2"}'
    with TestClient(create_app(settings)) as client:
        response = client.post(
            "/identify-stix",
            content=iter([body[:10], body[10:]]) if streamed else body,
            headers={"Content-Type": "application/json"},
        )
    assert response.status_code == 413


def test_multipart_size_limit(none_settings: Settings):
    settings = none_settings.model_copy(update={"max_upload_size": 100})
    with TestClient(create_app(settings)) as client:
        response = client.put("/identify-stix-file/report.txt", files={"file": ("report.txt", b"192.0.2.1")})
    assert response.status_code == 413


def test_text_extraction_limit_applies_when_json_limit_is_increased(none_settings: Settings):
    settings = none_settings.model_copy(update={"max_identify_json_size": 12_000_000})
    with TestClient(create_app(settings)) as client:
        response = client.post("/identify-stix", json={"text": "x" * 10_485_761})
    assert response.status_code == 413
    assert "character limit" in response.json()["message"]


@pytest.mark.parametrize("path", ["/identify-stix", "/identify-stix-vt"])
def test_identify_routes_accept_a_full_upload_chunk(none_settings: Settings, path: str):
    with TestClient(create_app(none_settings)) as client:
        response = client.post(path, json={"text": "x" * 10_485_760})
    assert response.status_code == 200


def test_larger_identify_limit_does_not_apply_to_other_json_routes(none_settings: Settings):
    with TestClient(create_app(none_settings)) as client:
        response = client.post("/misp-to-stix", json={"Event": {"info": "x" * 2_000_000}})
    assert response.status_code == 413
