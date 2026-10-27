"""Extract observable facts and explicit STIX 2.1 content from unstructured text.

Regexes locate candidates; Python parsers and the STIX library validate them.
Recognition is deliberately conservative: bare numbers are not process IDs,
arbitrary words are not base64 artifacts, and adjacent hashes do not prove that
they describe the same file. No external lookup or content execution is needed.
"""

import base64
import binascii
import ipaddress
import json
import re
from collections.abc import Callable, Iterator
from urllib.parse import urlsplit, urlunsplit

from stix2 import parse
from stix2.exceptions import STIXError
from stix2.v21 import (
    URL,
    Artifact,
    AutonomousSystem,
    Directory,
    DomainName,
    EmailAddress,
    File,
    Indicator,
    IPv4Address,
    IPv6Address,
    MACAddress,
    Process,
    Vulnerability,
    WindowsRegistryKey,
)
from stix2patterns.validator import run_validator

_LABEL = r"[a-z0-9](?:[a-z0-9-]{0,61}[a-z0-9])?"
_DOMAIN = rf"(?:{_LABEL}\.)+(?:[a-z]{{2,63}}|xn--[a-z0-9-]{{2,59}})"
_FILES = frozenset(
    "7z apk bat bin bz2 cab cfg conf csv dat deb dll dmg doc docm docx elf eml exe gz htm html "
    "ini iso jar java jpeg jpg js json lnk log msi odt pdf pem php png ppt pptx ps1 py rar rpm "
    "rtf sh sql svg sys tar tgz tif tiff tmp txt vbs war xls xlsm xlsx xml xz zip".split()
)
_HASH_NAMES = {
    "md5": ("MD5", 32),
    "sha1": ("SHA-1", 40),
    "sha224": ("SHA-224", 56),
    "sha256": ("SHA-256", 64),
    "sha384": ("SHA-384", 96),
    "sha512": ("SHA-512", 128),
    "sha3256": ("SHA3-256", 64),
    "sha3512": ("SHA3-512", 128),
}
_HASH_LENGTHS = {32: "MD5", 40: "SHA-1", 64: "SHA-256", 128: "SHA-512"}
_REGISTRY_ROOTS = {
    "HKLM": "HKEY_LOCAL_MACHINE",
    "HKCU": "HKEY_CURRENT_USER",
    "HKCR": "HKEY_CLASSES_ROOT",
    "HKU": "HKEY_USERS",
    "HKCC": "HKEY_CURRENT_CONFIG",
}
_PATTERN_START = re.compile(r"\[(?=\s*(?:\(\s*)*[a-z][a-z0-9-]*\s*:)")
_PATTERN_TAIL = re.compile(
    r"\s*(?:\)+|(?:AND|OR|FOLLOWEDBY)\s*\(*\s*(?=\[)|"
    r"WITHIN\s+\d+(?:\.\d+)?\s+SECONDS|REPEATS\s+\d+\s+TIMES|"
    r"START\s+t?'[^'\n]+'\s+STOP\s+t?'[^'\n]+')"
)


def _refang(text: str) -> tuple[str, list[int]]:
    positions = list(range(len(text)))

    def _substitute(expression, replacement):
        nonlocal text, positions
        parts, mapped, previous = [], [], 0
        for match in re.finditer(expression, text, re.IGNORECASE):
            value = replacement(match) if callable(replacement) else replacement
            parts.extend((text[previous : match.start()], value))
            mapped.extend(positions[previous : match.start()])
            mapped.extend([positions[match.start()]] * len(value))
            previous = match.end()
        parts.append(text[previous:])
        mapped.extend(positions[previous:])
        text, positions = "".join(parts), mapped

    _substitute(r"\[\.\]|\(\.\)|\{\.\}|\[dot\]", ".")
    _substitute(r"\[@\]|\(at\)|\[at\]", "@")
    _substitute(r"\[:\]", ":")
    _substitute(r"\b(hxxp|http)\[s\]", lambda m: m[1] + "s")
    _substitute(r"\bhxxps?(?=://)", lambda m: "https" if m[0].lower().endswith("s") else "http")
    return text, positions


def _domain(value: str) -> str:
    value = value.rstrip(".").encode("idna").decode("ascii").lower()
    if len(value) > 253 or not re.fullmatch(_DOMAIN, value, re.IGNORECASE):
        raise ValueError("Invalid domain")
    return value


def _trim_url(value: str) -> str:
    value = value.rstrip(".,;!?")
    for opening, closing in (("(", ")"), ("[", "]"), ("{", "}")):
        while value.endswith(closing) and value.count(closing) > value.count(opening):
            value = value[:-1]
    return value


def _url(value: str):
    value = _trim_url(value)
    parts = urlsplit(value)
    host = parts.hostname
    if not host or parts.port is not None and not 0 < parts.port <= 65535:
        raise ValueError("Invalid URL authority")
    try:
        address = ipaddress.ip_address(host)
        host = f"[{address.compressed}]" if address.version == 6 else str(address)
    except ValueError:
        # Numeric IPv4-like authorities must not fall through as hostnames.
        if re.fullmatch(r"[\d.]+", host):
            raise ValueError("Invalid IP address") from None
        host = _domain(host)
    userinfo = parts.netloc.rpartition("@")[0] + "@" if "@" in parts.netloc else ""
    netloc = userinfo + host + (f":{parts.port}" if parts.port is not None else "")
    return URL(value=urlunsplit((parts.scheme.lower(), netloc, parts.path, parts.query, parts.fragment)))


def _ip(value: str):
    address = ipaddress.ip_network(value, strict=False) if "/" in value else ipaddress.ip_address(value)
    constructor = IPv4Address if address.version == 4 else IPv6Address
    return constructor(value=str(address))


def _email(value: str):
    local, _, domain = value.rpartition("@")
    if len(local) > 64 or local.startswith(".") or local.endswith(".") or ".." in local:
        raise ValueError("Invalid email local part")
    value = local + "@" + _domain(domain)
    if len(value) > 254:
        raise ValueError("Invalid email length")
    return EmailAddress(value=value)


def _path(value: str) -> list:
    value = value.strip("\"'").rstrip(".,;")
    separator = "\\" if "\\" in value else "/"
    parent, _, name = value.rpartition(separator)
    if name.rpartition(".")[2].lower() in _FILES:
        directory = Directory(path=parent + separator if parent.endswith(":") or not parent else parent)
        return [directory, File(name=name, parent_directory_ref=directory.id)]
    return [Directory(path=value)]


def _patterns(text: str) -> Iterator[tuple[int, int, str]]:
    """Read complete observation groups, including list indices and qualifiers."""
    consumed = 0
    for match in _PATTERN_START.finditer(text):
        if match.start() < consumed:
            continue
        start = match.start()
        before = start
        while before > 0:
            before -= 1
            if text[before].isspace():
                continue
            if text[before] != "(":
                break
            start = before
        cursor = match.start()
        while cursor < len(text) and text[cursor] == "[":
            depth, quoted, escaped = 0, False, False
            for end in range(cursor, min(len(text), start + 16384)):
                char = text[end]
                if escaped:
                    escaped = False
                elif char == "\\" and quoted:
                    escaped = True
                elif char == "'":
                    quoted = not quoted
                elif not quoted:
                    depth += (char == "[") - (char == "]")
                    if depth == 0:
                        cursor = end + 1
                        break
            else:
                consumed = min(len(text), start + 16384)
                cursor = start
                break
            while tail := _PATTERN_TAIL.match(text, cursor):
                cursor = tail.end()
            if cursor >= len(text) or text[cursor] != "[":
                break
        if cursor <= start:
            continue
        # Do not silently turn a malformed compound expression into a valid
        # shorter indicator by dropping its trailing operator or qualifier.
        if re.match(r"\s+(?:AND|OR|FOLLOWEDBY|START|STOP|WITHIN|REPEATS)\b", text[cursor:]):
            cursor = text.find("\n", cursor) if "\n" in text[cursor:] else len(text)
        consumed = cursor
        yield start, cursor, text[start:cursor]


def _json_objects(text: str) -> Iterator[tuple[int, int]]:
    """Locate balanced JSON object spans in one pass, even in malformed input.

    Retrying JSONDecoder at every opening brace is quadratic for nested input.
    Quoted braces do not affect depth, and unfinished spans are simply ignored.
    """
    depth, start, quoted, escaped = 0, 0, False, False
    for position, char in enumerate(text):
        if not depth:
            if char == "{":
                depth, start = 1, position
            continue
        if escaped:
            escaped = False
        elif char == "\\" and quoted:
            escaped = True
        elif char == '"':
            quoted = not quoted
        elif not quoted:
            depth += (char == "{") - (char == "}")
            if not depth:
                yield start, position + 1


def _artifact_from_match(match):
    value = match[1]
    if not base64.b64decode(value, validate=True):
        raise ValueError("Empty artifact")
    return Artifact(payload_bin=value)


def _registry_key_from_match(match):
    value = match[0].strip("\"'").rstrip(".,;")
    root, _, suffix = value.partition("\\")
    return WindowsRegistryKey(key=_REGISTRY_ROOTS.get(root.upper(), root.upper()) + "\\" + suffix)


def _ssdeep_from_match(match):
    block_size = int(match[1])
    factor = block_size // 3
    if block_size % 3 or factor < 1 or factor & (factor - 1):
        raise ValueError("Invalid ssdeep block size")
    return File(hashes={"SSDEEP": match[0]})


def _hash_from_match(match):
    name, length = _HASH_NAMES[re.sub("[-_]", "", match[1].lower())]
    if len(match[2]) != length:
        raise ValueError("Incorrect hash length")
    return File(hashes={name: match[2].lower()})


def _integer_from_match(match, constructor, prop):
    value = int(match[1])
    if value > 2**32 - 1:
        raise ValueError("Integer out of range")
    return constructor(**{prop: value})


def _semantic_key(obj):
    return json.dumps(
        {key: value for key, value in obj.items() if key not in {"id", "created", "modified", "valid_from"}},
        sort_keys=True,
    )


def identify_stix(text: str) -> list[dict]:
    """Return deduplicated, validated STIX 2.1 objects in their source order.

    Existing STIX JSON and explicitly supplied patterns are preserved. Other
    candidates become observables; recognizing an IOC does not establish that
    it is malicious. Extraction does not infer relationships between unrelated
    filenames and hashes.
    """
    # Older clients sent JSON-stringified FileReader results inside `text`.
    try:
        unwrapped = json.loads(text)
        if isinstance(unwrapped, str):
            text = unwrapped
    except (ValueError, RecursionError):
        pass
    occupied = bytearray(len(text))
    found: list[tuple[int, dict, bool]] = []
    source_positions = None

    def _add(start: int, end: int, objects: list, *, preserved: bool = False) -> None:
        occupied[start:end] = b"\x01" * (end - start)
        position = source_positions[start] if source_positions is not None else start
        found.extend((position, json.loads(obj.serialize()), preserved) for obj in objects)

    # JSON decoding, not regex, handles nested STIX objects and bundles.
    for start, end in _json_objects(text):
        try:
            source = json.loads(text[start:end])
            if source.get("type") == "bundle":
                items = source.get("objects", [])
            elif source.get("spec_version") == "2.1":
                items = [source]
            else:
                continue
            if not items or not all(item.get("spec_version") == "2.1" for item in items):
                continue
            objects = [parse(item, version="2.1") for item in items]
        except (ValueError, TypeError, AttributeError, RecursionError, STIXError):
            continue
        _add(start, end, objects, preserved=True)

    for start, end, pattern in _patterns(text):
        if any(occupied[start:end]):
            continue
        try:
            if run_validator(pattern, stix_version="2.1"):
                continue
            _add(start, end, [Indicator(pattern=pattern, pattern_type="stix", pattern_version="2.1")])
        except (ValueError, RecursionError, STIXError):
            continue

    # Refanging changes offsets. Mask structured content first, then start a
    # fresh span map; source order among the remaining matches stays stable.
    text, source_positions = _refang("".join(" " if used else char for char, used in zip(text, occupied, strict=True)))
    occupied = bytearray(len(text))

    def _extract(expression: str, build: Callable, *, reserve_invalid: bool = False) -> None:
        for match in re.finditer(expression, text, re.IGNORECASE):
            start, end = match.span()
            if any(occupied[start:end]):
                continue
            try:
                result = build(match)
                objects = result if isinstance(result, list) else [result]
                _add(start, end, objects)
            except (ValueError, UnicodeError, binascii.Error, STIXError):
                if reserve_invalid:
                    occupied[start:end] = b"\x01" * (end - start)

    # Priority prevents URLs, emails and paths from producing spurious nested
    # domains, addresses, filenames, hashes or base64 artifacts.
    _extract(r"\b(?:https?|ftps?)://[^\s<>\"'`]+", lambda m: _url(m[0]), reserve_invalid=True)

    _extract(r"\b(?:base64|payload_bin)\s*[:=]\s*([a-z0-9+/]{8,}={0,2})(?![\w+/=])", _artifact_from_match)
    _extract(
        rf"(?<![\w.!#$%&'*+/=?^`{{|}}~@-])[a-z0-9.!#$%&'*+/=?^`{{|}}~-]+@{_DOMAIN}"
        r"(?![\w@-]|\.[a-z0-9])",
        lambda m: _email(m[0]),
        reserve_invalid=True,
    )
    registry_root = r"(?:HKEY_(?:LOCAL_MACHINE|CURRENT_USER|CLASSES_ROOT|USERS|CURRENT_CONFIG)|HKLM|HKCU|HKCR|HKU|HKCC)"

    _extract(rf'"{registry_root}\\[^"\n]+"|\b{registry_root}\\[^\s<>"\',;]+', _registry_key_from_match)
    path_start = r"(?:[a-z]:\\|\\\\|/|\./|\.\./|~/)"
    _extract(
        rf'"{path_start}[^"\n]+"|(?<![\w:/\\+=]){path_start}[^\s<>"\',;]+',
        lambda m: _path(m[0]),
    )

    # A short all-hex fuzzy hash can resemble an invalid IPv6 candidate.
    _extract(r"(?<![\w:])(\d{1,10}):[a-z0-9/+]{1,64}:[a-z0-9/+]{1,32}(?![\w/+:])", _ssdeep_from_match)
    _extract(r"(?<![\w:-])(?:[a-f0-9]{2}:){5}[a-f0-9]{2}(?![\w:-])", lambda m: MACAddress(value=m[0].lower()))
    _extract(
        r"(?<![\w:-])(?:[a-f0-9]{2}-){5}[a-f0-9]{2}(?![\w:-])",
        lambda m: MACAddress(value=m[0].lower().replace("-", ":")),
    )
    _extract(
        r"(?<![\w.:])(?:[a-f0-9]*:){2,}[a-f0-9:.]*(?:/\d{1,3})?(?![\w:/])",
        lambda m: _ip(m[0].rstrip(".")),
        reserve_invalid=True,
    )
    _extract(
        r"(?<![\w.])(?:\d{1,3}\.){3}\d{1,3}(?:/\d{1,3})?(?![\w/]|\.\w)",
        lambda m: _ip(m[0]),
        reserve_invalid=True,
    )

    _extract(
        r"\b(md5|sha[-_]?1|sha[-_]?(?:224|256|384|512)|sha3[-_]?(?:256|512))\s*[:=]\s*([a-f0-9]+)(?!\w)",
        _hash_from_match,
        reserve_invalid=True,
    )
    _extract(
        r"(?<![\w])(?:T1)?[a-f0-9]{70}(?!\w)",
        lambda m: File(hashes={"TLSH": m[0][-70:].lower()}),
    )
    _extract(
        r"(?<![\w])(?:[a-f0-9]{128}|[a-f0-9]{64}|[a-f0-9]{40}|[a-f0-9]{32})(?!\w)",
        lambda m: File(hashes={_HASH_LENGTHS[len(m[0])]: m[0].lower()}),
    )

    _extract(
        r"(?<![\w.-])[a-z0-9_-]+(?:\.[a-z0-9_-]+)+(?![\w-]|\.[\w-])",
        lambda m: File(name=m[0]) if m[0].rpartition(".")[2].lower() in _FILES else DomainName(value=_domain(m[0])),
    )
    _extract(
        r"(?<![\w-])CVE-\d{4}-\d{4,}(?![\w-])",
        lambda m: Vulnerability(
            name=m[0].upper(), external_references=[{"source_name": "cve", "external_id": m[0].upper()}]
        ),
    )

    _extract(r"\bPID\s*[:=#]?\s*(\d{1,10})(?![\w.])", lambda m: _integer_from_match(m, Process, "pid"))
    _extract(r"\bAS(?:N\s*[:=]?\s*)?(\d{1,10})(?![\w.])", lambda m: _integer_from_match(m, AutonomousSystem, "number"))

    # Preserve supplied identities and versions. Only newly recognized textual
    # facts deduplicate semantically (e.g. repeated PIDs with random STIX IDs).
    supplied = {_semantic_key(obj) for _, obj, preserved in found if preserved}
    result, seen = [], set()
    for _, obj, preserved in sorted(found, key=lambda entry: entry[0]):
        key = json.dumps(obj, sort_keys=True) if preserved else _semantic_key(obj)
        if not preserved and key in supplied:
            continue
        if key not in seen:
            seen.add(key)
            result.append(obj)
    return result
