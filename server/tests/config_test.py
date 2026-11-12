import asyncio
import base64
import json
from typing import Literal

import httpx
import pytest
from fastapi import HTTPException
from starlette.requests import Request

from api.keycloak import get_keycloak_users
from api.taxii import _get_auth_header
from controllers.admin import get_sso_roles, post_sso_role, remove_sso_role
from controllers.config import get_taxii_conf
from controllers.user import _get_group_list, format_user_profile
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
    header = _get_auth_header({"auth": "basic", "username": "user", "password": "secret"}, request)
    assert base64.b64decode(header.removeprefix("Basic ")) == b"user:secret"
    assert _get_auth_header({"auth": "oidc", "client": "imx"}, request) == ""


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
    settings = Settings(oidc_issuer="https://identity.example/realms/imx" if groups else "")

    users = asyncio.run(get_keycloak_users(request, groups, settings))

    assert [user["username"] for user in users] == expected_users
    assert len(requests) == len(expected_users)


@pytest.mark.parametrize(
    ("auth_mode", "provider", "status", "expected"),
    [
        ("oidc", "keycloak", 201, {"role": "analysts", "provider": "keycloak", "created": True}),
        ("oidc", "keycloak", 409, {"role": "analysts", "provider": "keycloak", "created": False}),
        ("oidc", "cognito", None, {"role": "analysts", "provider": None, "created": False}),
        ("basic", "keycloak", None, {"role": "analysts", "provider": None, "created": False}),
    ],
)
def test_sso_role_is_created_as_keycloak_realm_role(monkeypatch, auth_mode, provider, status, expected):
    requests = []

    def respond(request):
        requests.append(request)
        assert request.method == "POST"
        assert request.url.path == "/admin/realms/imx/roles"
        assert request.headers["Authorization"] == "Bearer admin-token"
        assert json.loads(request.content) == {"name": "analysts"}
        return httpx.Response(status)

    client_factory = httpx.AsyncClient
    monkeypatch.setattr(
        httpx, "AsyncClient", lambda **kwargs: client_factory(transport=httpx.MockTransport(respond), **kwargs)
    )
    request = Request({"type": "http", "headers": [(b"authorization", b"Bearer admin-token")]})
    settings = Settings(
        auth_mode=auth_mode,
        oidc_provider=provider,
        oidc_issuer="https://identity.example/realms/imx",
        config={"taxii_servers": {}},
    )

    assert asyncio.run(post_sso_role(request, "analysts", settings)) == expected
    assert len(requests) == (1 if status else 0)


def test_sso_role_reports_keycloak_failures(monkeypatch):
    client_factory = httpx.AsyncClient
    monkeypatch.setattr(
        httpx,
        "AsyncClient",
        lambda **kwargs: client_factory(transport=httpx.MockTransport(lambda _: httpx.Response(403)), **kwargs),
    )
    request = Request({"type": "http", "headers": [(b"authorization", b"Bearer user-token")]})
    settings = Settings(
        auth_mode="oidc",
        oidc_provider="keycloak",
        oidc_issuer="https://identity.example/realms/imx",
        config={"taxii_servers": {}},
    )

    with pytest.raises(HTTPException) as error:
        asyncio.run(post_sso_role(request, "analysts", settings))

    assert error.value.status_code == 403
    assert "manage-realm" in error.value.detail


def _keycloak_settings(
    auth_mode: Literal["none", "basic", "oidc"] = "oidc",
    oidc_provider: Literal["none", "keycloak", "cognito"] = "keycloak",
    admin_role: str = "imx-admin",
) -> Settings:
    return Settings(
        auth_mode=auth_mode,
        oidc_provider=oidc_provider,
        admin_role=admin_role,
        oidc_issuer="https://identity.example/realms/imx",
        config={"taxii_servers": {}},
    )


@pytest.mark.parametrize(
    ("settings", "status", "expected"),
    [
        (_keycloak_settings(), 204, {"role": "red team/a", "provider": "keycloak", "deleted": True}),
        (_keycloak_settings(), 404, {"role": "red team/a", "provider": "keycloak", "deleted": False}),
        (_keycloak_settings(oidc_provider="cognito"), None, {"role": "red team/a", "provider": None, "deleted": False}),
        (_keycloak_settings(auth_mode="basic"), None, {"role": "red team/a", "provider": None, "deleted": False}),
    ],
)
def test_sso_role_is_deleted_from_keycloak_realm(monkeypatch, settings, status, expected):
    requests = []

    def respond(request):
        requests.append(request)
        assert request.method == "DELETE"
        assert request.url.raw_path == b"/admin/realms/imx/roles/red%20team%2Fa"
        assert request.headers["Authorization"] == "Bearer admin-token"
        return httpx.Response(status)

    client_factory = httpx.AsyncClient
    monkeypatch.setattr(
        httpx, "AsyncClient", lambda **kwargs: client_factory(transport=httpx.MockTransport(respond), **kwargs)
    )
    request = Request({"type": "http", "headers": [(b"authorization", b"Bearer admin-token")]})

    assert asyncio.run(remove_sso_role(request, "red team/a", settings)) == expected
    assert len(requests) == (1 if status else 0)


@pytest.mark.parametrize(
    "role", ["imx-admin", "custom-admin", "offline_access", "uma_authorization", "default-roles-imx"]
)
def test_sso_role_delete_keeps_roles_needed_for_access(monkeypatch, role):
    requests = []

    def respond(request):
        requests.append(request)
        return httpx.Response(204)

    client_factory = httpx.AsyncClient
    monkeypatch.setattr(
        httpx, "AsyncClient", lambda **kwargs: client_factory(transport=httpx.MockTransport(respond), **kwargs)
    )
    request = Request({"type": "http", "headers": [(b"authorization", b"Bearer admin-token")]})
    settings = _keycloak_settings(admin_role="custom-admin" if role == "custom-admin" else "imx-admin")

    with pytest.raises(HTTPException) as error:
        asyncio.run(remove_sso_role(request, role, settings))

    assert error.value.status_code == 409
    assert requests == []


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
