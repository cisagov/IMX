import asyncio
import base64
import html
from collections.abc import Generator

import httpx
import pytest
from fastapi.testclient import TestClient
from pydantic import SecretStr

import api.analyst1 as a1_api
import controllers.analyst1 as a1_controller
from controllers.analyst1 import format_evidence, get_evidence_package
from main import create_app
from startup.env import Settings

EVIDENCE = {
    "id": 42,
    "title": {"name": "Phish wave", "classification": "U//FOUO"},
    "description": {"name": "Overview text"},
    "reportedDate": {"date": "2025-01-27"},
    "tlp": "green",
    "attackPattern": {"idNamePairs": [{"id": 1, "name": "Phishing [T1566]"}]},
    "actors": {"idNamePairs": [{"id": 7, "name": "Actor Seven"}]},
}
INDICATORS = [
    {"id": 1, "type": "domain", "value": {"name": "bad.example"}, "tlp": "clear"},
    {"id": 2, "type": "ip", "value": {"name": "192.0.2.8"}, "tlp": "amber+strict"},
    {"id": 3, "type": "url", "value": {"name": "http://bad.example/x"}, "tlp": "green"},
]


def _a1_upstream(calls: list[httpx.Request]):
    def handler(request: httpx.Request) -> httpx.Response:
        calls.append(request)
        path = request.url.path
        if path == "/api/1_0/evidence/":
            return httpx.Response(200, json={"results": [EVIDENCE], "page": 1, "totalPages": 1})
        if path == "/api/1_0/evidence/42":
            return httpx.Response(200, json=EVIDENCE)
        if path == "/api/1_0/evidence/42/indicator":
            page = int(request.url.params["page"])
            chunk = INDICATORS[:2] if page == 1 else INDICATORS[2:]
            return httpx.Response(200, json={"results": chunk, "page": page, "totalPages": 2})
        if path == "/api/1_0/evidence/42/stix":
            return httpx.Response(200, json={"type": "bundle", "objects": []})
        if path == "/api/1_0/actor/7":
            return httpx.Response(200, json={"id": 7, "country": {"name": "Nowhere"}})
        return httpx.Response(404, json={"message": "The requested resource was not found."})

    return handler


def _settings(enabled: bool = True) -> Settings:
    return Settings(
        app_name="test-a1",
        app_env="test",
        debug=False,
        auth_mode="none",
        cron_enabled=False,
        oidc_provider="none",
        a1_enabled=enabled,
        a1_url="https://a1.example/api/1_0/",
        a1_user="a1user",
        a1_pass=SecretStr("a1pass"),
        config={
            "taxii_servers": {"default": {"url": "https://taxii.example"}},
            "decider": {"enabled": False},
            "default_identity": {"name": "Test"},
            "tlp_config": {},
        },
    )


@pytest.fixture
def calls(monkeypatch: pytest.MonkeyPatch) -> list[httpx.Request]:
    recorded: list[httpx.Request] = []
    real_client = httpx.AsyncClient
    transport = httpx.MockTransport(_a1_upstream(recorded))
    monkeypatch.setattr(a1_api.httpx, "AsyncClient", lambda **kwargs: real_client(transport=transport, **kwargs))
    return recorded


@pytest.fixture
def a1_client(calls: list[httpx.Request]) -> Generator[TestClient]:
    with TestClient(create_app(_settings())) as test_client:
        yield test_client


def test_disabled_integration_returns_503() -> None:
    with TestClient(create_app(_settings(enabled=False))) as test_client:
        assert test_client.get("/a1/evidence/42").status_code == 503


def test_search_wraps_term_and_sends_server_side_credentials(a1_client: TestClient, calls: list[httpx.Request]) -> None:
    resp = a1_client.get("/a1/evidence", params={"search_term": "bad", "page": 2})
    assert resp.status_code == 200
    assert resp.json()["results"][0]["id"] == 42
    sent = calls[-1]
    assert sent.url.params["searchTerm"] == "*bad*"
    assert sent.url.params["indicatorValueOnlySearch"] == "true"
    assert sent.url.params["page"] == "2"
    assert sent.url.params["pageSize"] == "10"
    assert sent.headers["authorization"] == "Basic " + base64.b64encode(b"a1user:a1pass").decode()


def test_passthrough_routes(a1_client: TestClient, calls: list[httpx.Request]) -> None:
    assert a1_client.get("/a1/evidence/42").json()["id"] == 42
    assert a1_client.get("/a1/actor/7").json()["country"]["name"] == "Nowhere"
    assert a1_client.get("/a1/evidence/42/stix").json()["type"] == "bundle"
    assert calls[-1].url.params["stixVersion"] == "v2_1"


def test_upstream_404_is_reported(a1_client: TestClient) -> None:
    assert a1_client.get("/a1/actor/999").status_code == 404


def test_indicators_are_collected_across_pages(a1_client: TestClient) -> None:
    resp = a1_client.get("/a1/evidence/42/indicators")
    assert resp.status_code == 200
    assert [i["id"] for i in resp.json()] == [1, 2, 3]


def test_format_evidence_maps_legacy_fields() -> None:
    nodes = format_evidence(EVIDENCE, INDICATORS[:2])
    main = nodes[0]
    assert main["guid"] == "A-42"
    assert main["attribs"]["fouo"] == "1"
    assert main["attribs"]["tlp"] == "GREEN"
    assert main["attribs"]["patterns"] == ["Phishing [T1566]"]
    assert nodes[1]["attribs"] == {"name": "bad.example", "type": "Domain Watchlist", "tlp": "WHITE"}
    assert nodes[2] == {"type": "fqdn", "guid": "C-1", "attribs": {"fqdn": "bad.example"}}
    assert nodes[3]["attribs"]["tlp"] == "AMBER"
    assert nodes[4] == {"type": "ipv4", "guid": "C-2", "attribs": {"ip": "192.0.2.8"}}


def _decode(escaped: str) -> str:
    return html.unescape(escaped)


def test_get_stix_one_returns_escaped_xml_of_selected_indicators(
    a1_client: TestClient, calls: list[httpx.Request]
) -> None:
    resp = a1_client.post("/a1/stix-one", json={"evPkgs": [{"evID": 42, "indIDs": [1, 3]}], "forExport": True})
    assert resp.status_code == 200, resp.text
    assert resp.headers["content-type"].startswith("application/xml")
    # Escaped like the npm ``xml`` package output the client decodes.
    assert resp.text.startswith("&lt;?xml")
    assert "<" not in resp.text
    xml = _decode(resp.text)
    assert "bad.example" in xml
    assert "http://bad.example/x" in xml
    assert "192.0.2.8" not in xml
    assert any(c.url.path == "/api/1_0/actor/7" for c in calls)


def test_get_stix_one_matches_indicator_ids_strictly(a1_client: TestClient) -> None:
    resp = a1_client.post("/a1/stix-one", json={"evPkgs": [{"evID": 42, "indIDs": ["1"]}]})
    assert resp.status_code == 200
    assert "bad.example" not in _decode(resp.text)


@pytest.mark.parametrize("a1_tlp", ["green", "white", "amber", "AMBER"])
def test_get_stix_one_renders_accepted_tlp_without_selected_indicators(
    a1_client: TestClient, monkeypatch: pytest.MonkeyPatch, a1_tlp: str
) -> None:
    monkeypatch.setitem(EVIDENCE, "tlp", a1_tlp)
    resp = a1_client.post("/a1/stix-one", json={"evPkgs": [{"evID": 42, "indIDs": []}]})
    assert resp.status_code == 200, resp.text
    xml = _decode(resp.text)
    assert "<stix:Title>Phish wave</stix:Title>" in xml
    assert f'color="{a1_tlp.upper()}"' in xml
    assert "stix:Indicators" not in xml


@pytest.mark.parametrize("indicator_ids", [[], [1]])
@pytest.mark.parametrize(
    ("a1_tlp", "reason"),
    [
        ("clear", "TLP CLEAR is not accepted."),
        ("amber+strict", "TLP AMBER+STRICT is not accepted."),
        ("amberstrict", "TLP AMBERSTRICT is not accepted."),
        ("red", "TLP RED is not accepted."),
        (None, "The report has no TLP."),
    ],
)
def test_get_stix_one_explains_rejected_tlp(
    a1_client: TestClient, monkeypatch: pytest.MonkeyPatch, a1_tlp: str | None, reason: str, indicator_ids: list[int]
) -> None:
    monkeypatch.setitem(EVIDENCE, "tlp", a1_tlp)
    resp = a1_client.post("/a1/stix-one", json={"evPkgs": [{"evID": 42, "indIDs": indicator_ids}]})
    assert resp.status_code == 400
    assert resp.json()["message"] == (
        f"STIX 1.1 conversion failed for evidence 42: {reason} Accepted TLPs are GREEN, WHITE and AMBER."
    )


def test_get_stix_one_rejects_tlp_when_report_has_no_date(
    a1_client: TestClient, monkeypatch: pytest.MonkeyPatch
) -> None:
    # Without a date the converter skips the AIS marking, which would otherwise export this unmarked.
    monkeypatch.setitem(EVIDENCE, "tlp", "red")
    monkeypatch.delitem(EVIDENCE, "reportedDate")
    resp = a1_client.post("/a1/stix-one", json={"evPkgs": [{"evID": 42, "indIDs": []}]})
    assert resp.status_code == 400
    assert "TLP RED is not accepted." in resp.json()["message"]


def test_get_stix_one_explains_converter_rejection(a1_client: TestClient, monkeypatch: pytest.MonkeyPatch) -> None:
    def reject(*_args: object) -> str:
        raise ValueError("Report contains values incompatible with STIX 1.1")

    monkeypatch.setattr(a1_controller, "produce_xml", reject)
    resp = a1_client.post("/a1/stix-one", json={"evPkgs": [{"evID": 42, "indIDs": []}]})
    assert resp.status_code == 400
    assert resp.json()["message"] == (
        "STIX 1.1 conversion failed for evidence 42: Report contains values incompatible with STIX 1.1"
    )


def test_evidence_package_records_actor_country(calls: list[httpx.Request]) -> None:
    pkg = asyncio.run(get_evidence_package(_settings(), 42, [2]))
    assert pkg["actors"]["idNamePairs"][0]["country"] == "Nowhere"
    assert [i["id"] for i in pkg["indicators"]] == [2]


@pytest.mark.parametrize(
    ("body", "status", "message"),
    [
        ({"evPkgs": []}, 400, "No evPkgs found"),
        ({}, 400, "No evPkgs found"),
        ({"evPkgs": [{"indIDs": [1]}]}, 403, "EV Package Number: 0 not found."),
    ],
)
def test_get_stix_one_legacy_request_errors(a1_client: TestClient, body: dict, status: int, message: str) -> None:
    resp = a1_client.post("/a1/stix-one", json=body)
    assert resp.status_code == status
    assert resp.json()["message"] == message


def test_get_stix_one_upstream_failure_is_500(a1_client: TestClient) -> None:
    resp = a1_client.post("/a1/stix-one", json={"evPkgs": [{"evID": 999, "indIDs": []}]})
    assert resp.status_code == 500
    assert resp.json()["message"] == "Resource not found at: https://a1.example/api/1_0/evidence/999"


def test_get_stix_one_disabled_is_503() -> None:
    with TestClient(create_app(_settings(enabled=False))) as test_client:
        resp = test_client.post("/a1/stix-one", json={"evPkgs": [{"evID": 42, "indIDs": []}]})
    assert resp.status_code == 503
    assert resp.json()["message"] == "Analyst1 integration is not enabled"


def test_legacy_stix_one_path_is_removed(a1_client: TestClient) -> None:
    resp = a1_client.post("/get-stix-one", json={"evPkgs": [{"evID": 42, "indIDs": []}]})
    assert resp.status_code == 404
