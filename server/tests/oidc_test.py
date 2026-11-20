from datetime import UTC, datetime, timedelta
from unittest.mock import AsyncMock, Mock

import jwt
import pytest
from fastapi.testclient import TestClient

from main import create_app

pytestmark = pytest.mark.integration

_ISSUER = "https://identity.example/realms/imx"
_SIGNING_KEY = "test-only-signing-key-at-least-thirty-two-bytes"


@pytest.fixture
def oidc_client(none_settings, monkeypatch):
    settings = none_settings.model_copy(
        update={"auth_mode": "oidc", "oidc_issuer": _ISSUER, "oidc_client_id": "imx", "oidc_algorithms": ["HS256"]}
    )
    jwks_client = Mock()
    jwks_client.get_signing_key_from_jwt.return_value = Mock(key=_SIGNING_KEY)
    monkeypatch.setattr("auth.oidc.get_jwks_client", AsyncMock(return_value=jwks_client))
    with TestClient(create_app(settings)) as client:
        yield client, jwks_client


def _token(**claims):
    return jwt.encode(
        {
            "sub": "user-id",
            "username": "alice",
            "iss": _ISSUER,
            "exp": datetime.now(UTC) + timedelta(minutes=5),
            **claims,
        },
        _SIGNING_KEY,
        algorithm="HS256",
    )


@pytest.mark.parametrize("claims", [{"aud": "imx"}, {"azp": "imx", "aud": "other"}])
def test_oidc_accepts_configured_audience_or_authorized_party(oidc_client, claims):
    client, _ = oidc_client
    response = client.get("/users/me", headers={"Authorization": f"Bearer {_token(**claims)}"})
    assert response.status_code == 200
    assert response.json()["username"] == "alice"


@pytest.mark.parametrize(
    ("claims", "message"),
    [
        ({"aud": "other"}, "Token audience or authorized party is invalid"),
        ({}, "Token audience or authorized party is invalid"),
        ({"aud": "imx", "exp": 0}, "Token has expired"),
        ({"aud": "imx", "iss": "https://other.example"}, "Token validation failed"),
    ],
)
def test_oidc_token_rejections_remain_unauthorized(oidc_client, claims, message):
    client, _ = oidc_client
    response = client.get("/users/me", headers={"Authorization": f"Bearer {_token(**claims)}"})
    assert response.status_code == 401
    assert message in response.json()["detail"]
    assert response.headers["WWW-Authenticate"] == 'Bearer error="invalid_token"'


def test_oidc_invalid_signature_is_unauthorized(oidc_client):
    client, jwks_client = oidc_client
    jwks_client.get_signing_key_from_jwt.return_value = Mock(key="another-test-key-at-least-thirty-two-bytes")
    response = client.get("/users/me", headers={"Authorization": f"Bearer {_token(aud='imx')}"})
    assert response.status_code == 401
    assert "Signature verification failed" in response.json()["detail"]


def test_oidc_provider_connection_failure_is_bad_gateway(oidc_client):
    client, jwks_client = oidc_client
    jwks_client.get_signing_key_from_jwt.side_effect = jwt.PyJWKClientConnectionError("Provider unavailable")
    response = client.get("/users/me", headers={"Authorization": f"Bearer {_token(aud='imx')}"})
    assert response.status_code == 502
    assert "Unable to verify token with identity provider" in response.json()["detail"]


def test_oidc_unexpected_internal_failure_is_not_reported_as_provider_failure(oidc_client):
    client, jwks_client = oidc_client
    jwks_client.get_signing_key_from_jwt.side_effect = RuntimeError("Internal failure")
    response = client.get("/users/me", headers={"Authorization": f"Bearer {_token(aud='imx')}"})
    assert response.status_code == 500
    assert "Internal authentication error" in response.json()["detail"]
