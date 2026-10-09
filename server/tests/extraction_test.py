"""Text recognition should preserve evidence and emit valid STIX 2.1 objects."""

import json

import pytest
from stix2 import parse
from stix2.v21 import Bundle, File, IPv4Address, Malware, Relationship
from stix2patterns.validator import run_validator

from controllers.extraction import identify_stix

pytestmark = pytest.mark.unit


def test_common_observables_refang_normalize_and_deduplicate():
    objects = identify_stix(
        "192[.]0[.]2[.]1; 192.0.2.1. 2001:0db8:0:0:0:0:0:1; 2001:db8::1 "
        "AA-BB-CC-DD-EE-FF aa:bb:cc:dd:ee:ff user+tag[@]Example[.]technology "
        "A.B.C.D.Example.technology. hxxps://EXAMPLE[.]COM/payload.exe?a=1&b=2#part"
    )
    assert [(obj["type"], obj["value"]) for obj in objects] == [
        ("ipv4-addr", "192.0.2.1"),
        ("ipv6-addr", "2001:db8::1"),
        ("mac-addr", "aa:bb:cc:dd:ee:ff"),
        ("email-addr", "user+tag@example.technology"),
        ("domain-name", "a.b.c.d.example.technology"),
        ("url", "https://example.com/payload.exe?a=1&b=2#part"),
    ]
    for obj in objects:
        assert obj["spec_version"] == "2.1"
        assert parse(obj, version="2.1").id == obj["id"]
    assert objects[0]["id"] == IPv4Address(value="192.0.2.1").id


def test_networks_and_bracketed_ipv6_urls():
    objects = identify_stix("192.0.2.17/24 [2001:db8::1] 2001:db8::1234/32 https://[2001:db8::1]:8443/a?q=x")
    assert [obj["value"] for obj in objects] == [
        "192.0.2.0/24",
        "2001:db8::1",
        "2001:db8::/32",
        "https://[2001:db8::1]:8443/a?q=x",
    ]


@pytest.mark.parametrize(
    "text",
    [
        "999.1.2.3 1234.1.2.3 192.0.2.1/99 192.0.2.1suffix",
        "2001:db8:::1 2001:db8::1/999 2001:db8::1suffix",
        # An invalid numeric authority exercises semantic validation, without
        # advertising a numeric network target to repository URL checks.
        "http://" + "999.1.2.3/payload.exe https://example.com:99999/evil.exe",
        "prefix" + "a" * 64 + "suffix",
        "January 2025 12345 67890 ordinary words and/or 24/7",
        "bad..local@example.com -bad.example example..com abc_def.example",
        "SHA-512: " + "a" * 512,
        "SHA-256: " + "a" * 32,
    ],
)
def test_invalid_candidates_do_not_leak_partial_objects(text):
    assert identify_stix(text) == []


def test_hash_lengths_names_and_conflicting_values_remain_separate():
    objects = identify_stix(" ".join(["A" * 32, "b" * 40, "c" * 64, "d" * 128, "e" * 64, "A" * 32]))
    assert [obj["hashes"] for obj in objects] == [
        {"MD5": "a" * 32},
        {"SHA-1": "b" * 40},
        {"SHA-256": "c" * 64},
        {"SHA-512": "d" * 128},
        {"SHA-256": "e" * 64},
    ]
    assert all("name" not in obj for obj in objects)
    assert all(parse(obj, version="2.1").type == "file" for obj in objects)


def test_labeled_sha3_fuzzy_hashes_and_versioned_tlsh():
    objects = identify_stix(f"SHA3-256: {'a' * 64} T1{'b' * 70} 3:aB+/cd:AB+/cd 3:abc:def")
    assert [obj["hashes"] for obj in objects] == [
        {"SHA3-256": "a" * 64},
        {"TLSH": "b" * 70},
        {"SSDEEP": "3:aB+/cd:AB+/cd"},
        {"SSDEEP": "3:abc:def"},
    ]


def test_filename_and_unrelated_hash_are_not_merged():
    objects = identify_stix("payload.exe another.dll " + "a" * 64)
    assert [obj.get("name") for obj in objects] == ["payload.exe", "another.dll", None]
    assert objects[-1]["hashes"] == {"SHA-256": "a" * 64}


def test_paths_and_registry_keys_preserve_case_and_spaces():
    objects = identify_stix(r'"C:\Program Files\Evil.exe" /tmp/payload.sh HKLM\Software\Evil')
    assert [(obj["type"], obj.get("path", obj.get("name", obj.get("key")))) for obj in objects] == [
        ("directory", r"C:\Program Files"),
        ("file", "Evil.exe"),
        ("directory", "/tmp"),
        ("file", "payload.sh"),
        ("windows-registry-key", r"HKEY_LOCAL_MACHINE\Software\Evil"),
    ]
    assert objects[1]["parent_directory_ref"] == objects[0]["id"]
    assert objects[3]["parent_directory_ref"] == objects[2]["id"]


def test_explicit_process_asn_artifact_and_cve_have_correct_stix_properties():
    objects = identify_stix("PID: 1234 ASN: 64512 base64: aGVsbG8gd29ybGQ= CVE-2025-123456")
    assert [obj["type"] for obj in objects] == ["process", "autonomous-system", "artifact", "vulnerability"]
    assert objects[0]["pid"] == 1234
    assert objects[1]["number"] == 64512
    assert objects[2]["payload_bin"] == "aGVsbG8gd29ybGQ="
    assert objects[3]["external_references"] == [{"source_name": "cve", "external_id": "CVE-2025-123456"}]
    assert all(parse(obj, version="2.1") for obj in objects)


@pytest.mark.parametrize(
    "pattern",
    [
        "[ipv4-addr:value = '192.0.2.1']",
        "[(ipv4-addr:value = '192.0.2.1' OR ipv4-addr:value = '192.0.2.2')]",
        "([ipv4-addr:value = '192.0.2.1'] FOLLOWEDBY [domain-name:value = 'example.com']) WITHIN 30 SECONDS",
        "[file:hashes.'SHA-256' = '" + "a" * 64 + "'] REPEATS 2 TIMES",
        "[file:name = 'a.exe'] START t'2025-01-01T00:00:00Z' STOP t'2025-01-02T00:00:00Z'",
        "[email-message:to_refs[*].value = 'user@example.com']",
        "[url:value = 'https://example.com/a[1]']",
    ],
)
def test_complete_patterns_become_valid_indicators_without_nested_iocs(pattern):
    objects = identify_stix("Pattern: " + pattern)
    assert len(objects) == 1
    assert objects[0]["type"] == "indicator"
    assert objects[0]["pattern"] == pattern
    assert objects[0]["pattern_type"] == "stix"
    assert objects[0]["pattern_version"] == "2.1"
    assert not run_validator(objects[0]["pattern"], stix_version="2.1")


@pytest.mark.parametrize(
    "pattern",
    [
        "[ipv4-addr:value = ]",
        "[ipv4-addr:value = '192.0.2.1'] AND nonsense",
        "[ipv4-addr:value = '192.0.2.1'] WITHIN nonsense",
        "[ipv4-addr:value = '192.0.2.1'",
    ],
)
def test_malformed_patterns_are_not_silently_truncated(pattern):
    assert not any(obj["type"] == "indicator" for obj in identify_stix(pattern))


def test_existing_stix_json_objects_and_bundles_are_preserved():
    malware = Malware(name="Example malware", is_family=True)
    address = IPv4Address(value="192.0.2.1")
    objects = identify_stix("Report:\n" + Bundle(malware, address).serialize() + "\n192.0.2.1")
    assert objects == [json.loads(malware.serialize()), json.loads(address.serialize())]
    assert identify_stix(malware.serialize()) == [json.loads(malware.serialize())]


def test_distinct_supplied_objects_and_versions_keep_ids_and_references():
    first = Malware(name="Example malware", is_family=True)
    second = Malware(name="Example malware", is_family=True)
    newer = first.new_version(description="New evidence")
    first_file = File(id="file--be41da02-e44a-4a7d-9b73-4313f86cdbb3", name="same.exe")
    second_file = File(id="file--722fc6ad-f2b6-4d8e-8430-fea464d640db", name="same.exe")
    relationship = Relationship(source_ref=second.id, target_ref=second_file.id, relationship_type="related-to")
    sources = [first, second, newer, first_file, second_file, relationship]
    objects = identify_stix(Bundle(*sources).serialize())
    assert objects == [json.loads(obj.serialize()) for obj in sources]


def test_malformed_nested_json_does_not_retry_decoder_at_every_brace(monkeypatch):
    original_loads = json.loads
    attempts = []

    def count_loads(value, *args, **kwargs):
        attempts.append(len(value))
        return original_loads(value, *args, **kwargs)

    monkeypatch.setattr(json, "loads", count_loads)
    assert identify_stix("{" * 10000) == []
    assert len(attempts) == 1


def test_legacy_json_stringified_text_preserves_real_delimiters():
    assert [obj["value"] for obj in identify_stix(json.dumps("192.0.2.1\nexample.com"))] == [
        "192.0.2.1",
        "example.com",
    ]


def test_source_order_survives_refanging_before_a_pattern():
    pattern = "[ipv4-addr:value = '192.0.2.2']"
    objects = identify_stix("a[dot]example " + pattern + " b[dot]example")
    assert [obj["type"] for obj in objects] == ["domain-name", "indicator", "domain-name"]


def test_url_paths_are_case_sensitive_but_domains_are_not():
    objects = identify_stix("https://EXAMPLE.com/Case https://example.com/case Example.COM example.com")
    assert [obj["value"] for obj in objects] == ["https://example.com/Case", "https://example.com/case", "example.com"]
