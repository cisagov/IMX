"""Bounded, in-memory document text extraction without Java or external services."""

from __future__ import annotations

import io
import re
import struct
import zipfile
from email import policy
from email.message import MIMEPart
from email.parser import BytesParser
from html.parser import HTMLParser
from pathlib import PurePath

import msoffcrypto
import olefile
import xlrd
from defusedxml import ElementTree
from msoffcrypto.format.ooxml import OOXMLFile
from pypdf import PdfReader, apply_configuration
from pypdf.errors import LimitReachedError
from striprtf.striprtf import rtf_to_text

_MAX_UPLOAD_BYTES = 20 * 1024 * 1024
_MAX_EXPANDED_BYTES = 40 * 1024 * 1024
MAX_EXTRACTED_CHARS = 2_000_000
_MAX_ARCHIVE_MEMBERS = 2_000
_MAX_PDF_PAGES = 500
_OLE_SIGNATURE = b"\xd0\xcf\x11\xe0\xa1\xb1\x1a\xe1"
_TEXT_EXTENSIONS = {".txt", ".text", ".json", ".csv", ".tsv", ".log", ".md", ".yaml", ".yml"}
_OFFICE_EXTENSIONS = {".doc", ".docx", ".docm", ".xls", ".xlsx", ".xlsm", ".pptx", ".pptm"}
_XML_EXTENSIONS = {".xml", ".svg"}
_MIME_EXTENSIONS = {
    "text/plain": ".txt",
    "text/csv": ".csv",
    "application/json": ".json",
    "application/xml": ".xml",
    "text/xml": ".xml",
    "text/html": ".html",
    "application/pdf": ".pdf",
    "application/rtf": ".rtf",
    "text/rtf": ".rtf",
    "application/msword": ".doc",
    "application/vnd.ms-excel": ".xls",
    "application/vnd.openxmlformats-officedocument.wordprocessingml.document": ".docx",
    "application/vnd.openxmlformats-officedocument.spreadsheetml.sheet": ".xlsx",
    "application/vnd.openxmlformats-officedocument.presentationml.presentation": ".pptx",
    "application/vnd.oasis.opendocument.text": ".odt",
    "application/vnd.oasis.opendocument.spreadsheet": ".ods",
    "application/vnd.oasis.opendocument.presentation": ".odp",
    "message/rfc822": ".eml",
}


class DocumentExtractionError(ValueError):
    """A safe client-facing document error, with the corresponding HTTP status."""

    def __init__(self, detail: str, status_code: int = 400):
        super().__init__(detail)
        self.detail = detail
        self.status_code = status_code


def _bounded_text(parts) -> str:
    output: list[str] = []
    size = 0
    for part in parts:
        size += len(part) + bool(output)
        if size > MAX_EXTRACTED_CHARS:
            raise DocumentExtractionError("Extracted document text exceeds the character limit.", 413)
        output.append(part)
    return "\n".join(output)


def _decode_text(contents: bytes) -> str:
    if contents.startswith((b"\xff\xfe\0\0", b"\0\0\xfe\xff")):
        text = contents.decode("utf-32")
    elif contents.startswith((b"\xff\xfe", b"\xfe\xff")):
        text = contents.decode("utf-16")
    else:
        try:
            text = contents.decode("utf-8-sig")
        except UnicodeDecodeError:
            text = contents.decode("cp1252")
    if any(ord(char) < 32 and char not in "\t\n\r\f" for char in text):
        raise DocumentExtractionError("The file contains binary data rather than readable text.")
    return text


class _HTMLText(HTMLParser):
    _BLOCKS = {"p", "div", "br", "li", "tr", "td", "th", "h1", "h2", "h3", "h4", "section", "article"}

    def __init__(self):
        super().__init__(convert_charrefs=True)
        self._parts: list[str] = []
        self._hidden = 0

    def handle_starttag(self, tag, attrs):
        if tag in {"script", "style"}:
            self._hidden += 1
        elif tag in self._BLOCKS and not self._hidden:
            self._parts.append("\n")

    def handle_endtag(self, tag):
        if tag in {"script", "style"} and self._hidden:
            self._hidden -= 1
        elif tag in self._BLOCKS and not self._hidden:
            self._parts.append("\n")

    def handle_data(self, data):
        if not self._hidden:
            self._parts.append(data)


def _html_text(contents: bytes) -> str:
    parser = _HTMLText()
    parser.feed(_decode_text(contents))
    parser.close()
    return "".join(parser._parts)


def _xml(contents: bytes):
    # Disallow DTDs/entities, including local-file entities; never resolve links.
    return ElementTree.fromstring(contents, forbid_dtd=True, forbid_entities=True, forbid_external=True)


def _local_name(tag: str) -> str:
    return tag.rsplit("}", 1)[-1]


def _office_xml_text(contents: bytes) -> str:
    """Preserve text across inline runs, but separate paragraphs and table cells."""
    parts: list[str] = []
    for _, element in ElementTree.iterparse(
        io.BytesIO(contents), events=("end",), forbid_dtd=True, forbid_entities=True, forbid_external=True
    ):
        tag = _local_name(element.tag)
        if tag in {"t", "tab", "br", "cr"}:
            parts.append((element.text or "") if tag == "t" else "\n")
        elif tag in {"p", "tr", "tc"}:
            parts.append("\n")
    return "".join(parts)


def _checked_archive(contents: bytes) -> zipfile.ZipFile:
    archive = zipfile.ZipFile(io.BytesIO(contents))
    entries = archive.infolist()
    if len(entries) > _MAX_ARCHIVE_MEMBERS or sum(entry.file_size for entry in entries) > _MAX_EXPANDED_BYTES:
        archive.close()
        raise DocumentExtractionError("The expanded document exceeds the size limit.", 413)
    if any(entry.flag_bits & 1 for entry in entries):
        archive.close()
        raise DocumentExtractionError("ZIP-level document encryption is not supported.", 415)
    if len({entry.filename for entry in entries}) != len(entries):
        archive.close()
        raise DocumentExtractionError("The document archive contains duplicate entries.")
    return archive


def _xlsx_text(archive: zipfile.ZipFile) -> str:
    names = archive.namelist()
    strings = []
    if "xl/sharedStrings.xml" in names:
        root = _xml(archive.read("xl/sharedStrings.xml"))
        strings = [
            "".join(run.text or "" for run in node.iter() if _local_name(run.tag) == "t")
            for node in root
            if _local_name(node.tag) == "si"
        ]
    parts = []
    for name in sorted(names):
        if not re.fullmatch(r"xl/worksheets/sheet\d+\.xml", name):
            continue
        root = _xml(archive.read(name))
        for cell in root.iter():
            if _local_name(cell.tag) != "c":
                continue
            cell_type = cell.get("t")
            values = [node.text or "" for node in cell.iter() if _local_name(node.tag) == "v"]
            if cell_type == "s" and values:
                index = int(values[0])
                if not 0 <= index < len(strings):
                    raise DocumentExtractionError("The workbook contains an invalid shared-string reference.")
                parts.append(strings[index])
            elif cell_type == "inlineStr":
                parts.append("".join(node.text or "" for node in cell.iter() if _local_name(node.tag) == "t"))
            else:
                parts.extend(values)
    return _bounded_text(parts)


def _zip_document_text(contents: bytes, extension: str) -> str:
    with _checked_archive(contents) as archive:
        names = archive.namelist()
        if extension in {".docx", ".docm"}:
            if "word/document.xml" not in names:
                raise DocumentExtractionError("The Word document is missing its text content.")
            selected = [
                name
                for name in names
                if re.fullmatch(r"word/(?:document|header\d+|footer\d+|footnotes|endnotes|comments)\.xml", name)
            ]
            return _bounded_text(_office_xml_text(archive.read(name)) for name in sorted(selected))
        if extension in {".xlsx", ".xlsm"}:
            if "xl/workbook.xml" not in names:
                raise DocumentExtractionError("The Excel document is missing its workbook.")
            return _xlsx_text(archive)
        if extension in {".pptx", ".pptm"}:
            selected = [
                name for name in names if re.fullmatch(r"ppt/(?:slides/slide|notesSlides/notesSlide)\d+\.xml", name)
            ]
            if not selected:
                raise DocumentExtractionError("The presentation is missing its slides.")
            return _bounded_text(_office_xml_text(archive.read(name)) for name in sorted(selected))
        if "META-INF/manifest.xml" in names:
            manifest = _xml(archive.read("META-INF/manifest.xml"))
            if any(_local_name(node.tag) == "encryption-data" for node in manifest.iter()):
                raise DocumentExtractionError(
                    "Encrypted OpenDocument files are not supported; decrypt the file first.", 415
                )
        root = _xml(archive.read("content.xml"))
        return _bounded_text("".join(node.itertext()) for node in root.iter() if _local_name(node.tag) in {"p", "h"})


def _decrypt_office(contents: bytes, password: str | None) -> bytes:
    office = msoffcrypto.OfficeFile(io.BytesIO(contents))
    if not office.is_encrypted():
        return contents
    if password is None:
        raise DocumentExtractionError("This Office document is encrypted; supply its password.")
    try:
        output = io.BytesIO()
        if isinstance(office, OOXMLFile):
            office.load_key(password=password, verify_password=True)
            office.decrypt(output, verify_integrity=True)
        else:
            office.load_key(password=password)
            office.decrypt(output)
    except msoffcrypto.exceptions.InvalidKeyError as exc:
        raise DocumentExtractionError(
            "The Office document password is incorrect or its encrypted content is damaged."
        ) from exc
    except msoffcrypto.exceptions.DecryptionError as exc:
        raise DocumentExtractionError("The Office document could not be decrypted with the supplied password.") from exc
    decrypted = output.getvalue()
    if len(decrypted) > _MAX_EXPANDED_BYTES:
        raise DocumentExtractionError("The decrypted document exceeds the size limit.", 413)
    return decrypted


def _word_piece_text(word: bytes, table: bytes) -> str:
    """Read Word 97+ CLX/PlcPcd pieces (MS-DOC sections 2.4.1, 2.8.35)."""
    if len(word) < 0x1AA or struct.unpack_from("<H", word)[0] != 0xA5EC:
        raise DocumentExtractionError("This legacy Word document layout is not supported; save it as DOCX.", 415)
    if struct.unpack_from("<H", word, 2)[0] < 0xC1:
        raise DocumentExtractionError("Word documents older than Word 97 are not supported; save as DOCX.", 415)
    offset, length = struct.unpack_from("<II", word, 0x1A2)
    if not length or offset + length > len(table):
        raise DocumentExtractionError("The Word document has an invalid text piece table.")
    clx = table[offset : offset + length]
    position = 0
    while position < len(clx) and clx[position] == 1:
        if position + 3 > len(clx):
            raise DocumentExtractionError("The Word document has truncated formatting data.")
        position += 3 + struct.unpack_from("<H", clx, position + 1)[0]
    if position + 5 > len(clx) or clx[position] != 2:
        raise DocumentExtractionError("The Word document has no valid text piece table.")
    piece_length = struct.unpack_from("<I", clx, position + 1)[0]
    pieces = clx[position + 5 : position + 5 + piece_length]
    if len(pieces) != piece_length or piece_length < 4 or (piece_length - 4) % 12:
        raise DocumentExtractionError("The Word document has a malformed text piece table.")
    count = (piece_length - 4) // 12
    parts = []
    total = 0
    for index in range(count):
        start, end = struct.unpack_from("<II", pieces, index * 4)
        if end < start:
            raise DocumentExtractionError("The Word document has an invalid character range.")
        chars = end - start
        total += chars
        if total > MAX_EXTRACTED_CHARS:
            raise DocumentExtractionError("Extracted document text exceeds the character limit.", 413)
        encoded_offset = struct.unpack_from("<I", pieces, (count + 1) * 4 + index * 8 + 2)[0]
        compressed = bool(encoded_offset & 0x40000000)
        byte_offset = encoded_offset & 0x3FFFFFFF
        if compressed:
            byte_offset //= 2
        byte_length = chars if compressed else chars * 2
        if byte_offset + byte_length > len(word):
            raise DocumentExtractionError("The Word document contains a truncated text piece.")
        parts.append(word[byte_offset : byte_offset + byte_length].decode("cp1252" if compressed else "utf-16-le"))
    text = "".join(parts)
    return re.sub(r"[\x00-\x08\x0b-\x1f]", "\n", text)


def _doc_text(contents: bytes) -> str:
    with olefile.OleFileIO(io.BytesIO(contents)) as document:
        word = document.openstream("WordDocument").read()
        if len(word) < 12:
            raise DocumentExtractionError("The Word document is truncated.")
        flags = struct.unpack_from("<H", word, 10)[0]
        if flags & 0x0100:
            raise DocumentExtractionError("The Word document is still encrypted.")
        table = document.openstream("1Table" if flags & 0x0200 else "0Table").read()
        return _word_piece_text(word, table)


def _xls_text(contents: bytes) -> str:
    workbook = xlrd.open_workbook(file_contents=contents, on_demand=True)
    try:
        return _bounded_text(
            str(cell.value)
            for sheet in workbook.sheets()
            for row in sheet
            for cell in row
            if cell.ctype != xlrd.XL_CELL_EMPTY
        )
    finally:
        workbook.release_resources()


def _pdf_text(contents: bytes, password: str | None) -> str:
    # Context-local limits are safe for concurrent requests and leave no globals
    # changed. Text extraction never needs the optional external image decoder.
    with apply_configuration(
        maximum_declared_stream_length=_MAX_EXPANDED_BYTES,
        array_based_stream_maximum_output_length=_MAX_EXPANDED_BYTES,
        zlib_maximum_output_length=_MAX_EXPANDED_BYTES,
        lzw_maximum_output_length=_MAX_EXPANDED_BYTES,
        run_length_maximum_output_length=_MAX_EXPANDED_BYTES,
        image_maximum_buffer_size=_MAX_EXPANDED_BYTES,
        page_tree_maximum_entries=_MAX_PDF_PAGES * 2,
        jbig2dec_binary=None,
    ):
        try:
            reader = PdfReader(io.BytesIO(contents))
            if reader.is_encrypted and not reader.decrypt(password or ""):
                message = (
                    "This PDF is encrypted; supply its password."
                    if password is None
                    else "The PDF password is incorrect."
                )
                raise DocumentExtractionError(message)
            if len(reader.pages) > _MAX_PDF_PAGES:
                raise DocumentExtractionError("The PDF exceeds the page limit.", 413)
            text = _bounded_text(page.extract_text() or "" for page in reader.pages)
        except LimitReachedError as exc:
            raise DocumentExtractionError("The expanded PDF exceeds the processing limit.", 413) from exc
    if not text.strip():
        raise DocumentExtractionError("This PDF has no extractable text. Image-only PDFs require OCR before importing.")
    return text


def _email_text(contents: bytes) -> str:
    message = BytesParser(policy=policy.default).parsebytes(contents)
    parts = [str(message.get(header, "")) for header in ("From", "To", "Cc", "Subject")]
    pending: list[MIMEPart] = [message]
    while pending:
        part = pending.pop()
        if part.get_content_disposition() == "attachment":
            continue
        if part.is_multipart():
            pending.extend(reversed(list(part.iter_parts())))
            continue
        payload = part.get_payload(decode=True)
        if not isinstance(payload, bytes):
            continue
        if part.get_content_type() == "text/plain":
            parts.append(payload.decode(part.get_content_charset() or "utf-8", errors="replace"))
        elif part.get_content_type() == "text/html":
            parts.append(_html_text(payload))
    return _bounded_text(parts)


def extract_document_text(
    contents: bytes,
    filename: str,
    content_type: str | None = None,
    password: str | None = None,
    *,
    max_bytes: int = _MAX_UPLOAD_BYTES,
) -> str:
    """Extract text from common report formats; never execute macros or fetch links.

    Passwords decrypt PDF and supported Microsoft Office encryption only. Generic
    archives, encrypted OpenDocument, image OCR, and pre-Word-97 DOC are unsupported.
    All paths remain in memory and every malformed/unsupported file fails explicitly.
    """
    if len(contents) > max_bytes:
        raise DocumentExtractionError("The uploaded document exceeds the size limit.", 413)
    if not contents:
        raise DocumentExtractionError("The uploaded document is empty.", 400)
    extension = PurePath(filename).suffix.lower()
    if not extension:
        extension = _MIME_EXTENSIONS.get((content_type or "").partition(";")[0].strip().lower(), "")
    try:
        if extension in _OFFICE_EXTENSIONS and contents.startswith(_OLE_SIGNATURE):
            contents = _decrypt_office(contents, password)
        if extension in _TEXT_EXTENSIONS:
            text = _decode_text(contents)
        elif extension in {".html", ".htm"}:
            text = _html_text(contents)
        elif extension in _XML_EXTENSIONS:
            text = _bounded_text(_xml(contents).itertext())
        elif extension == ".pdf":
            text = _pdf_text(contents, password)
        elif extension == ".rtf" or extension == ".doc" and contents.lstrip().startswith(b"{\\rtf"):
            if not contents.lstrip().startswith(b"{\\rtf"):
                raise DocumentExtractionError("The file does not contain a valid RTF document.")
            text = rtf_to_text(contents.decode("latin-1"))
        elif extension == ".doc":
            text = _doc_text(contents)
        elif extension == ".xls":
            text = _xls_text(contents)
        elif extension in _OFFICE_EXTENSIONS | {".odt", ".ods", ".odp"}:
            text = _zip_document_text(contents, extension)
        elif extension == ".eml":
            text = _email_text(contents)
        else:
            raise DocumentExtractionError(
                "Unsupported document type. Upload text, PDF, Office, OpenDocument, RTF or EML.", 415
            )
        if len(text) > MAX_EXTRACTED_CHARS:
            raise DocumentExtractionError("Extracted document text exceeds the character limit.", 413)
        return text
    except DocumentExtractionError:
        raise
    except Exception as exc:
        # Parser exception strings can contain document text or password material.
        raise DocumentExtractionError(
            "The document is malformed or uses an unsupported encoding or encryption."
        ) from exc
