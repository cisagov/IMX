import asyncio
import base64
import json
from typing import Literal

import httpx
import pytest
from fastapi import HTTPException
from pydantic import SecretStr
from starlette.requests import Request

from api.http import BearerAuth
from api.keycloak import get_keycloak_users
from api.oidc import _TOKEN_CACHE
from api.taxii import TaxiiAuth, get_taxii_auth
from controllers.admin import get_sso_roles, get_sso_users
from controllers.config import get_public_config, get_taxii_conf
from controllers.user import _get_group_list, format_user_profile, get_selected_usernames
from endpoints.admin import _require_admin
from endpoints.admin import router as admin_router
from startup.config import load_custom_config
from startup.env import Settings

pytestmark = pytest.mark.unit


def test_keycloak_profile_filters_roles_without_mutating_claims():
    roles = ["offline_access", "uma_authorization", "default-roles-imx", "imx-user", "analysts"]
    user = {"preferred_username": "alice", "realm_access": {"roles": roles.copy()}}
    settings = Settings(oidc_provider="keycloak", config={"taxii_servers": {}})
    profile = format_user_profile(user, settings)
    assert profile == {"username": "alice", "roles": ["imx-user", "analysts"]}
    assert user["realm_access"]["roles"] == roles
    assert _get_group_list(profile["roles"]) == ["analysts"]
    assert profile["roles"] == ["imx-user", "analysts"]


def test_config_loader_validates_json_and_unwraps_custom_config(tmp_path):
    config_file = tmp_path / "config.json"
    config_file.write_text('{"custom_config": {"taxii_servers": {}}}')
    config, loaded_file = load_custom_config(config_file)
    assert config == {"taxii_servers": {}}
    assert loaded_file == str(config_file)
    config_file.write_text("[]")
    with pytest.raises(ValueError, match="JSON object"):
        load_custom_config(config_file)


@pytest.fixture
def config_files(tmp_path, monkeypatch):
    repository = tmp_path / "repository"
    server = repository / "server"
    working = tmp_path / "working"
    server.mkdir(parents=True)
    working.mkdir()
    monkeypatch.setattr("startup.config._BASE_DIR", server)
    monkeypatch.chdir(working)
    monkeypatch.delenv("CONFIG_PATH", raising=False)
    return [
        working / "config.json",
        server / "config.json",
        repository / "config.json",
        repository / "config.json.example",
    ]


@pytest.mark.parametrize("first_present", range(4), ids=["working", "server", "repository", "example"])
def test_config_loader_searches_private_locations_before_example(config_files, first_present):
    for index, path in enumerate(config_files[first_present:], start=first_present):
        path.write_text(json.dumps({"source": index}))

    config, loaded_file = load_custom_config()

    assert config == {"source": first_present}
    assert loaded_file == str(config_files[first_present])


@pytest.mark.parametrize("via_environment", [False, True], ids=["argument", "environment"])
def test_config_loader_explicit_path_overrides_private_and_example(
    config_files, tmp_path, monkeypatch, via_environment
):
    for path in config_files:
        path.write_text('{"source": "default"}')
    explicit = tmp_path / "selected.json"
    explicit.write_text('{"source": "selected"}')
    monkeypatch.setenv("CONFIG_PATH", str(explicit if via_environment else config_files[0]))

    config, loaded_file = load_custom_config(None if via_environment else explicit)

    assert config == {"source": "selected"}
    assert loaded_file == str(explicit)


@pytest.mark.parametrize("via_environment", [False, True], ids=["argument", "environment"])
def test_config_loader_missing_explicit_path_does_not_fall_back(config_files, tmp_path, monkeypatch, via_environment):
    for path in config_files:
        path.write_text("{}")
    missing = tmp_path / "missing.json"
    if via_environment:
        monkeypatch.setenv("CONFIG_PATH", str(missing))

    with pytest.raises(FileNotFoundError, match="CONFIG_PATH"):
        load_custom_config(None if via_environment else missing)


@pytest.mark.parametrize("content", ["{", "[]"], ids=["invalid-json", "not-an-object"])
def test_config_loader_invalid_private_file_does_not_fall_back(config_files, content):
    config_files[2].write_text(content)
    config_files[3].write_text('{"source": "example"}')

    with pytest.raises(ValueError):
        load_custom_config()


def test_config_loader_empty_private_file_does_not_fall_back(config_files):
    config_files[2].write_text("{}")
    config_files[3].write_text('{"source": "example"}')

    assert load_custom_config() == ({}, str(config_files[2]))


def test_config_loader_without_private_or_example_file_returns_empty_config(config_files):
    assert load_custom_config() == ({}, None)


def test_unknown_taxii_target_is_a_not_found_error():
    settings = Settings(config={"taxii_servers": {}})
    with pytest.raises(HTTPException) as error:
        get_taxii_conf(settings, "unknown")
    assert error.value.status_code == 404


def test_taxii_basic_auth_reads_config_dictionary():
    request = Request({"type": "http", "headers": []})
    basic = asyncio.run(get_taxii_auth({"auth": "basic", "username": "user", "password": "secret"}, request))
    assert isinstance(basic, TaxiiAuth)
    assert isinstance(basic.auth, httpx.BasicAuth)
    assert basic.verify is True
    req = httpx.Request("GET", "https://taxii.example")
    next(basic.auth.auth_flow(req))
    assert base64.b64decode(req.headers["Authorization"].removeprefix("Basic ")) == b"user:secret"

    oidc = asyncio.run(get_taxii_auth({"auth": "oidc", "client": "imx", "ssl": False}, request))
    assert isinstance(oidc.auth, BearerAuth)
    assert oidc.auth.token == ""
    assert oidc.verify is False
    none_auth = asyncio.run(get_taxii_auth({"auth": "none"}, request))
    assert none_auth == TaxiiAuth(auth=None, verify=True)


@pytest.mark.parametrize(
    ("groups", "expected_users"),
    [
        ([], []),
        (["all"], ["all"]),
        (["all", "analysts"], ["all"]),
        (["analysts", "reviewers"], ["analysts", "reviewers"]),
    ],
)
def test_keycloak_user_lookup_respects_group_selection(monkeypatch, groups, expected_users):
    requests = []

    def respond(request):
        requests.append(request)
        assert request.headers["Authorization"] == "Bearer admin-token"
        path = request.url.path
        assert path.startswith("/admin/realms/imx/")
        username = path.split("/")[-2] if "/roles/" in path else "all"
        return httpx.Response(200, json=[{"username": username}])

    client_factory = httpx.AsyncClient
    monkeypatch.setattr(
        httpx, "AsyncClient", lambda **kwargs: client_factory(transport=httpx.MockTransport(respond), **kwargs)
    )
    request = Request({"type": "http", "headers": [(b"authorization", b"Bearer admin-token")]})
    settings = Settings(
        oidc_issuer="https://identity.example/realms/imx" if groups else "",
        oidc_client_secret=SecretStr(""),
    )

    users = asyncio.run(get_keycloak_users(request, groups, settings))

    assert [user["username"] for user in users] == expected_users
    assert len(requests) == len(expected_users)


def _keycloak_settings(
    auth_mode: Literal["none", "basic", "oidc"] = "oidc",
    oidc_provider: Literal["none", "keycloak", "cognito"] = "keycloak",
) -> Settings:
    return Settings(
        auth_mode=auth_mode,
        oidc_provider=oidc_provider,
        oidc_issuer="https://identity.example/realms/imx",
        oidc_client_secret=SecretStr(""),
        config={"taxii_servers": {}},
    )


def test_selected_usernames_resolve_only_the_callers_own_groups(monkeypatch):
    def respond(request):
        assert request.url.path == "/admin/realms/imx/roles/analysts/users"
        return httpx.Response(200, json=[{"username": "bob"}, {"username": "alice"}])

    client_factory = httpx.AsyncClient
    monkeypatch.setattr(
        httpx, "AsyncClient", lambda **kwargs: client_factory(transport=httpx.MockTransport(respond), **kwargs)
    )
    request = Request({"type": "http", "headers": [(b"authorization", b"Bearer user-token")]})
    user = {"username": "alice", "roles": ["imx-user", "imx-admin", "analysts"]}
    settings = _keycloak_settings()

    assert asyncio.run(get_selected_usernames(request, user, "alice+bob", None, settings)) == ["alice", "bob"]
    assert asyncio.run(get_selected_usernames(request, user, "", "analysts", settings)) == ["alice", "bob"]
    assert asyncio.run(
        get_selected_usernames(request, user, "", "analysts", _keycloak_settings(oidc_provider="cognito"))
    ) == ["alice"]

    for group in ("reviewers", "imx-admin", "imx-user"):
        with pytest.raises(HTTPException) as error:
            asyncio.run(get_selected_usernames(request, user, "", group, settings))
        assert error.value.status_code == 403


@pytest.mark.parametrize(
    ("settings", "expected"),
    [
        (_keycloak_settings(), ["imx-admin", "imx-user", "analysts"]),
        (_keycloak_settings(oidc_provider="cognito"), []),
        (_keycloak_settings(auth_mode="basic"), []),
    ],
)
def test_sso_roles_lists_keycloak_realm_roles_without_built_ins(monkeypatch, settings, expected):
    requests = []
    realm_roles = ["offline_access", "imx-admin", "uma_authorization", "imx-user", "default-roles-imx", "analysts"]

    def respond(request):
        requests.append(request)
        assert request.method == "GET"
        assert request.url.path == "/admin/realms/imx/roles"
        assert request.headers["Authorization"] == "Bearer admin-token"
        return httpx.Response(200, json=[{"id": name, "name": name, "composite": False} for name in realm_roles])

    client_factory = httpx.AsyncClient
    monkeypatch.setattr(
        httpx, "AsyncClient", lambda **kwargs: client_factory(transport=httpx.MockTransport(respond), **kwargs)
    )
    request = Request({"type": "http", "headers": [(b"authorization", b"Bearer admin-token")]})

    assert asyncio.run(get_sso_roles(request, settings)) == expected
    assert len(requests) == (1 if expected else 0)


def test_sso_users_carry_only_id_name_and_effective_realm_roles_without_built_ins(monkeypatch):
    effective_roles = {
        "id-1": ["offline_access", "imx-user", "default-roles-imx", "imx-admin", "uma_authorization"],
        "id-2": ["default-roles-imx"],
    }

    def respond(request):
        assert request.method == "GET"
        assert request.headers["Authorization"] == "Bearer admin-token"
        path = request.url.path
        if path == "/admin/realms/imx/users":
            return httpx.Response(
                200,
                json=[
                    {"id": "id-1", "username": "alice", "email": "alice@example.com", "access": {"manage": True}},
                    {"id": "id-2", "username": "bob", "firstName": "Bob", "createdTimestamp": 1},
                ],
            )
        user_id = path.removeprefix("/admin/realms/imx/users/").removesuffix("/role-mappings/realm/composite")
        return httpx.Response(200, json=[{"id": name, "name": name} for name in effective_roles[user_id]])

    client_factory = httpx.AsyncClient
    monkeypatch.setattr(
        httpx, "AsyncClient", lambda **kwargs: client_factory(transport=httpx.MockTransport(respond), **kwargs)
    )
    request = Request({"type": "http", "headers": [(b"authorization", b"Bearer admin-token")]})

    assert asyncio.run(get_sso_users(request, _keycloak_settings())) == [
        {"id": "id-1", "username": "alice", "roles": ["imx-admin", "imx-user"]},
        {"id": "id-2", "username": "bob", "roles": []},
    ]


def test_public_config_exposes_upload_limits(monkeypatch):
    async def last_access(_user):
        return "N/A"

    monkeypatch.setattr("controllers.config.get_and_update_last_access", last_access)
    settings = Settings(config={}, max_text_upload_size=104_857_600, max_upload_size=20_971_520)
    request = Request({"type": "http", "headers": [], "state": {}})
    config = asyncio.run(get_public_config(request, settings))
    assert config["max_text_upload_size"] == 104_857_600
    assert config["max_upload_size"] == 20_971_520


def test_keycloak_uses_cached_service_account_token_for_team_lookup(monkeypatch):
    _TOKEN_CACHE.clear()
    token_requests = 0
    api_requests = []

    def respond(request):
        nonlocal token_requests
        if request.url.path.endswith("/.well-known/openid-configuration"):
            return httpx.Response(200, json={"token_endpoint": "https://identity.example/realms/imx/protocol/token"})
        if request.url.path == "/realms/imx/protocol/token":
            token_requests += 1
            body = request.content.decode()
            assert "grant_type=client_credentials" in body
            assert "client_id=imx" in body
            assert "client_secret=service-secret" in body
            return httpx.Response(200, json={"access_token": "svc-token", "expires_in": 300})
        api_requests.append(request.url.path)
        assert request.headers["Authorization"] == "Bearer svc-token"
        if request.url.path == "/admin/realms/imx/roles/team-a/users":
            return httpx.Response(200, json=[{"username": "alice"}, {"username": "bob"}])
        if request.url.path == "/admin/realms/imx/roles/team-b/users":
            return httpx.Response(200, json=[{"username": "bob"}, {"username": "carol"}])
        return httpx.Response(404)

    async def last_access(_user):
        return "N/A"

    client_factory = httpx.AsyncClient
    monkeypatch.setattr(
        httpx, "AsyncClient", lambda **kwargs: client_factory(transport=httpx.MockTransport(respond), **kwargs)
    )
    monkeypatch.setattr("controllers.config.get_and_update_last_access", last_access)

    settings = Settings(
        auth_mode="oidc",
        oidc_provider="keycloak",
        oidc_issuer="https://identity.example/realms/imx",
        oidc_client_id="imx",
        oidc_client_secret=SecretStr("service-secret"),
        config={"taxii_servers": {}},
    )
    request = Request(
        {
            "type": "http",
            "headers": [(b"authorization", b"Bearer user-token")],
            "state": {
                "user": {"preferred_username": "alice", "realm_access": {"roles": ["imx-user", "team-a", "team-b"]}}
            },
        }
    )

    first = asyncio.run(get_public_config(request, settings))
    second = asyncio.run(get_public_config(request, settings))

    assert first["user_list"] == ["alice", "bob", "carol"]
    assert second["user_list"] == ["alice", "bob", "carol"]
    assert token_requests == 1
    assert set(api_requests) == {"/admin/realms/imx/roles/team-a/users", "/admin/realms/imx/roles/team-b/users"}
    _TOKEN_CACHE.clear()


def test_public_config_falls_back_to_current_user_on_keycloak_403(monkeypatch):
    def respond(_request):
        return httpx.Response(403, text="Forbidden")

    async def last_access(_user):
        return "N/A"

    client_factory = httpx.AsyncClient
    monkeypatch.setattr(
        httpx, "AsyncClient", lambda **kwargs: client_factory(transport=httpx.MockTransport(respond), **kwargs)
    )
    monkeypatch.setattr("controllers.config.get_and_update_last_access", last_access)

    settings = _keycloak_settings()
    request = Request(
        {
            "type": "http",
            "headers": [(b"authorization", b"Bearer user-token")],
            "state": {"user": {"preferred_username": "alice", "realm_access": {"roles": ["imx-user", "team-a"]}}},
        }
    )

    config = asyncio.run(get_public_config(request, settings))
    assert config["user_list"] == ["alice"]


def test_admin_router_requires_admin_role_in_oidc_mode():
    assert any(dep.dependency is _require_admin for dep in admin_router.dependencies)

    settings = _keycloak_settings()
    non_admin_req = Request(
        {
            "type": "http",
            "headers": [],
            "state": {"user": {"preferred_username": "alice", "realm_access": {"roles": ["imx-user", "team-a"]}}},
        }
    )

    with pytest.raises(HTTPException) as exc_info:
        _require_admin(non_admin_req, settings)
    assert exc_info.value.status_code == 403

    admin_req = Request(
        {
            "type": "http",
            "headers": [],
            "state": {"user": {"preferred_username": "admin", "realm_access": {"roles": ["imx-admin"]}}},
        }
    )
    _require_admin(admin_req, settings)
    _require_admin(non_admin_req, _keycloak_settings(auth_mode="none"))
