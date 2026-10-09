import io
import struct
import zipfile

import pytest
from msoffcrypto.format.ooxml import OOXMLFile
from pypdf import PdfWriter
from pypdf.generic import DecodedStreamObject, DictionaryObject, NameObject

from controllers import documents
from controllers.documents import DocumentExtractionError, extract_document_text

pytestmark = pytest.mark.unit


_CONTENT_TYPES = (
    '<Types xmlns="http://schemas.openxmlformats.org/package/2006/content-types">'
    '<Override PartName="/word/document.xml" '
    'ContentType="application/vnd.openxmlformats-officedocument.wordprocessingml.document.main+xml"/>'
    "</Types>"
)


def _zip_document(files: dict[str, str]) -> bytes:
    output = io.BytesIO()
    with zipfile.ZipFile(output, "w", zipfile.ZIP_DEFLATED) as archive:
        for name, text in files.items():
            archive.writestr(name, text)
    return output.getvalue()


def _docx_document() -> bytes:
    return _zip_document(
        {
            "[Content_Types].xml": _CONTENT_TYPES,
            "word/document.xml": '<w:document xmlns:w="urn:word"><w:body><w:p>'
            "<w:r><w:t>198.51.</w:t></w:r><w:r><w:t>100.7</w:t></w:r></w:p>"
            "<w:p><w:r><w:t>example.org</w:t></w:r></w:p></w:body></w:document>",
            "word/header1.xml": '<w:hdr xmlns:w="urn:word"><w:p><w:r><w:t>header.test</w:t></w:r></w:p></w:hdr>',
        }
    )


def _pdf_document(password: str | None = None, empty: bool = False) -> bytes:
    writer = PdfWriter()
    page = writer.add_blank_page(width=600, height=800)
    if not empty:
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
        stream.set_data(b"BT /F1 12 Tf 50 700 Td (198.51.100.9 example.org) Tj ET")
        page[NameObject("/Contents")] = writer._add_object(stream)
    if password is not None:
        writer.encrypt(password, algorithm="AES-256")
    output = io.BytesIO()
    writer.write(output)
    return output.getvalue()


@pytest.mark.parametrize("extension", ["txt", "json", "csv", "log", "md"])
def test_plain_text_preserves_observables(extension):
    assert extract_document_text(b"198.51.100.8\nexample.org", f"report.{extension}") == "198.51.100.8\nexample.org"


@pytest.mark.parametrize("encoding", ["utf-8-sig", "utf-16", "utf-32", "cp1252"])
def test_text_encoding(encoding):
    text = "Report: café.example"
    assert extract_document_text(text.encode(encoding), "report.txt") == text


def test_html_joins_inline_runs_and_ignores_script_and_style():
    contents = b"<p>198.51.<b>100.8</b></p><p>example.org &amp; x.test</p><script>hidden.test</script>"
    text = extract_document_text(contents, "report.html")
    assert "198.51.100.8" in text
    assert "example.org & x.test" in text
    assert "hidden.test" not in text


def test_mime_type_fallback_for_extensionless_filename():
    assert extract_document_text(b"example.org", "report", "text/plain; charset=utf-8") == "example.org"


def test_xml_text_and_entity_rejection():
    assert extract_document_text(
        b"<report><ip>198.51.100.8</ip><domain>example.org</domain></report>", "report.xml"
    ) == ("198.51.100.8\nexample.org")
    malicious = b'<!DOCTYPE doc [<!ENTITY secret SYSTEM "file:///etc/passwd">]><doc>&secret;</doc>'
    with pytest.raises(DocumentExtractionError, match="malformed"):
        extract_document_text(malicious, "report.xml")


def test_word_runs_headers_and_paragraphs():
    text = extract_document_text(_docx_document(), "report.docx")
    assert "198.51.100.7\nexample.org" in text
    assert "header.test" in text


def test_encrypted_office_with_valid_missing_and_invalid_password():
    # msoffcrypto's experimental encryption writer requires a package larger
    # than the OLE mini-stream cutoff. A ZIP comment keeps the fixture valid.
    plain = io.BytesIO(_docx_document())
    with zipfile.ZipFile(plain, "a") as archive:
        archive.comment = b"fixture padding " * 400
    output = io.BytesIO()
    OOXMLFile(plain).encrypt("document-secret", output)
    contents = output.getvalue()
    with pytest.raises(DocumentExtractionError, match="encrypted"):
        extract_document_text(contents, "report.docx")
    with pytest.raises(DocumentExtractionError, match="password"):
        extract_document_text(contents, "report.docx", password="wrong")
    assert "198.51.100.7" in extract_document_text(contents, "report.docx", password="document-secret")


def test_xlsx_resolves_shared_and_inline_strings_without_unused_or_formula_values():
    contents = _zip_document(
        {
            "xl/workbook.xml": "<workbook/>",
            "xl/sharedStrings.xml": "<sst><si><t>example.</t><r><t>org</t></r></si><si><t>unused.test</t></si></sst>",
            "xl/worksheets/sheet1.xml": '<worksheet><sheetData><row><c t="s"><v>0</v></c>'
            '<c t="inlineStr"><is><t>198.51.100.8</t></is></c>'
            '<c><f>HYPERLINK("https://formula.test")</f><v>7</v></c></row></sheetData></worksheet>',
        }
    )
    text = extract_document_text(contents, "report.xlsx")
    assert text == "example.org\n198.51.100.8\n7"
    assert "unused.test" not in text
    assert "formula.test" not in text


@pytest.mark.parametrize("extension", ["odt", "ods", "odp"])
def test_open_document(extension):
    contents = _zip_document({"content.xml": "<document><p>example.<span>org</span></p><p>198.51.100.8</p></document>"})
    assert extract_document_text(contents, f"report.{extension}") == "example.org\n198.51.100.8"


def test_encrypted_open_document_is_explicitly_unsupported():
    contents = _zip_document(
        {
            "META-INF/manifest.xml": "<manifest><file-entry><encryption-data/></file-entry></manifest>",
            "content.xml": "<document/>",
        }
    )
    with pytest.raises(DocumentExtractionError, match="Encrypted OpenDocument") as error:
        extract_document_text(contents, "report.odt", password="secret")
    assert error.value.status_code == 415


def test_powerpoint_text_and_notes():
    contents = _zip_document(
        {
            "ppt/slides/slide1.xml": "<slide><p><t>198.51.</t><t>100.8</t></p></slide>",
            "ppt/notesSlides/notesSlide1.xml": "<notes><p><t>example.org</t></p></notes>",
        }
    )
    text = extract_document_text(contents, "report.pptx")
    assert "198.51.100.8" in text
    assert "example.org" in text


def test_rtf_text_and_disguised_word_rtf():
    contents = rb"{\rtf1\ansi Report: 198.51.100.8\par example.org}"
    assert "198.51.100.8\nexample.org" in extract_document_text(contents, "report.rtf")
    assert "example.org" in extract_document_text(contents, "report.doc")


def test_pdf_text_and_passwords():
    assert "example.org" in extract_document_text(_pdf_document(), "report.pdf")
    encrypted = _pdf_document("document-secret")
    with pytest.raises(DocumentExtractionError, match="encrypted"):
        extract_document_text(encrypted, "report.pdf")
    with pytest.raises(DocumentExtractionError, match="password is incorrect"):
        extract_document_text(encrypted, "report.pdf", password="wrong")
    assert "198.51.100.9" in extract_document_text(encrypted, "report.pdf", password="document-secret")


def test_image_only_pdf_is_reported_instead_of_silently_returning_no_objects():
    with pytest.raises(DocumentExtractionError, match="OCR"):
        extract_document_text(_pdf_document(empty=True), "report.pdf")


def test_email_decodes_body_without_processing_attachments():
    contents = (
        b"From: reporter@example.org\r\nSubject: Report\r\nMIME-Version: 1.0\r\n"
        b'Content-Type: multipart/mixed; boundary="boundary"\r\n\r\n'
        b"--boundary\r\nContent-Type: text/plain\r\nContent-Transfer-Encoding: base64\r\n\r\n"
        b"MTk4LjUxLjEwMC44\r\n"
        b"--boundary\r\nContent-Type: text/plain\r\nContent-Disposition: attachment; filename=evil.txt\r\n\r\n"
        b"attachment.test\r\n--boundary--\r\n"
    )
    text = extract_document_text(contents, "report.eml")
    assert "reporter@example.org" in text
    assert "198.51.100.8" in text
    assert "attachment.test" not in text


def test_xls_biff8_text():
    def record(code, payload):
        return struct.pack("<HH", code, len(payload)) + payload

    def bof(kind):
        return record(0x809, struct.pack("<HHHHII", 0x0600, kind, 0x0DBB, 1997, 0x41, 0x06))

    eof = record(0x0A, b"")
    globals_prefix = bof(0x05) + record(0x42, struct.pack("<H", 1252))
    # BOUNDSHEET offset points to the following worksheet BOF.
    sheet_offset = len(globals_prefix) + 4 + 9 + len(eof)
    sheet = bof(0x10) + record(0x200, struct.pack("<IIHHH", 0, 1, 0, 1, 0))
    text = b"198.51.100.8"
    sheet += record(0x204, struct.pack("<HHHHB", 0, 0, 0, len(text), 0) + text) + eof
    contents = globals_prefix + record(0x85, struct.pack("<IBBBB", sheet_offset, 0, 0, 1, 0) + b"S") + eof + sheet
    assert extract_document_text(contents, "report.xls") == "198.51.100.8"


def _word_streams() -> tuple[bytes, bytes]:
    word = bytearray(512)
    struct.pack_into("<HH", word, 0, 0xA5EC, 0xC1)
    first = b"198.51.100.8 "
    second = "\u00e9xample.org\r".encode("utf-16-le")
    first_offset = len(word)
    word.extend(first)
    second_offset = len(word)
    word.extend(second)
    # Two pieces: compressed single-byte characters followed by UTF-16.
    positions = struct.pack("<III", 0, len(first), len(first) + len(second) // 2)
    pieces = positions + struct.pack("<HIH", 0, 0x40000000 | first_offset * 2, 0)
    pieces += struct.pack("<HIH", 0, second_offset, 0)
    table = b"\x02" + struct.pack("<I", len(pieces)) + pieces
    struct.pack_into("<II", word, 0x1A2, 0, len(table))
    return bytes(word), table


def test_legacy_word_piece_table_preserves_fragmented_unicode_text():
    word, table = _word_streams()
    assert documents._word_piece_text(word, table) == "198.51.100.8 \u00e9xample.org\n"


def test_legacy_word_rejects_out_of_bounds_piece():
    word, table = _word_streams()
    with pytest.raises(DocumentExtractionError, match="truncated text piece"):
        documents._word_piece_text(word[:512], table)


@pytest.mark.parametrize("extension", ["pdf", "docx", "doc", "xlsx", "xls", "xml", "rtf"])
def test_corrupt_files_return_document_errors(extension):
    with pytest.raises(DocumentExtractionError) as error:
        extract_document_text(b"not a valid document", f"report.{extension}")
    assert error.value.status_code in {400, 415}


def test_empty_binary_and_unsupported_files_fail_explicitly():
    for contents, name, status in [
        (b"", "report.txt", 400),
        (b"\0bad", "report.txt", 400),
        (b"data", "report.zip", 415),
    ]:
        with pytest.raises(DocumentExtractionError) as error:
            extract_document_text(contents, name)
        assert error.value.status_code == status


def test_upload_and_extraction_limits(monkeypatch):
    with pytest.raises(DocumentExtractionError) as error:
        extract_document_text(b"oversized", "report.txt", max_bytes=2)
    assert error.value.status_code == 413
    monkeypatch.setattr(documents, "MAX_EXTRACTED_CHARS", 5)
    with pytest.raises(DocumentExtractionError) as error:
        extract_document_text(b"example.org", "report.txt")
    assert error.value.status_code == 413


def test_zip_expansion_limit_is_checked_before_reading_entries(monkeypatch):
    contents = _docx_document()
    monkeypatch.setattr(documents, "_MAX_EXPANDED_BYTES", 20)
    with pytest.raises(DocumentExtractionError, match="expanded document") as error:
        extract_document_text(contents, "report.docx")
    assert error.value.status_code == 413


def test_word_xml_rejects_entities():
    contents = _zip_document({"word/document.xml": '<!DOCTYPE d [<!ENTITY x "example.org">]><d><t>&x;</t></d>'})
    with pytest.raises(DocumentExtractionError, match="malformed"):
        extract_document_text(contents, "report.docx")


def test_legacy_word_ole_container_end_to_end():
    """Use an actual CFB container, with no Office app or external fixture needed."""
    word, table = _word_streams()
    free, end, fat = 0xFFFFFFFF, 0xFFFFFFFE, 0xFFFFFFFD
    header = bytearray(512)
    header[:8] = documents._OLE_SIGNATURE
    struct.pack_into("<HHHHH", header, 24, 0x3E, 3, 0xFFFE, 9, 6)
    struct.pack_into("<IIIIIIIII", header, 40, 0, 1, 1, 0, 4096, end, 0, end, 0)
    struct.pack_into("<109I", header, 76, 0, *([free] * 108))
    chains = [fat, end, *range(3, 10), end, *range(11, 18), end]
    fat_sector = struct.pack("<128I", *chains, *([free] * (128 - len(chains))))

    def entry(name, kind, start, size, child=free, right=free):
        directory = bytearray(128)
        encoded = (name + "\0").encode("utf-16-le")
        directory[: len(encoded)] = encoded
        struct.pack_into("<HBBIII", directory, 64, len(encoded), kind, 1, free, right, child)
        struct.pack_into("<IQ", directory, 116, start, size)
        return directory

    directory = entry("Root Entry", 5, end, 0, child=1)
    directory += entry("WordDocument", 2, 2, 4096, right=2)
    directory += entry("0Table", 2, 10, 4096)
    directory += bytes(128)
    contents = bytes(header + fat_sector + directory) + word.ljust(4096, b"\0") + table.ljust(4096, b"\0")
    assert extract_document_text(contents, "report.doc") == "198.51.100.8 \u00e9xample.org\n"


def test_pdf_stream_limit_is_context_local_and_enforced(monkeypatch):
    from pypdf import PdfReader, get_configuration

    original = get_configuration()
    writer = PdfWriter()
    page = PdfReader(io.BytesIO(_pdf_document())).pages[0]
    stream = DecodedStreamObject()
    stream.set_data(b" " * 2000 + b"BT /F1 12 Tf (example.org) Tj ET")
    page[NameObject("/Contents")] = stream.flate_encode()
    writer.add_page(page)
    output = io.BytesIO()
    writer.write(output)
    monkeypatch.setattr(documents, "_MAX_EXPANDED_BYTES", 1000)
    with pytest.raises(DocumentExtractionError, match="expanded PDF") as error:
        extract_document_text(output.getvalue(), "report.pdf")
    assert error.value.status_code == 413
    assert get_configuration() == original
