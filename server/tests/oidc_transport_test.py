import asyncio
import io
import json
import ssl
from datetime import UTC, datetime, timedelta
from email.message import Message
from typing import Any
from urllib.error import URLError
from urllib.parse import urlsplit
from urllib.response import addinfourl

import httpx
import jwt
import pytest
from cryptography import x509
from cryptography.hazmat.primitives import hashes, serialization
from cryptography.hazmat.primitives.asymmetric import rsa
from cryptography.x509.oid import NameOID
from fastapi import HTTPException, Request
from jwt.algorithms import RSAAlgorithm

from api.keycloak import get_keycloak_users
from api.oidc import get_jwks_client
from startup.env import Settings

pytestmark = pytest.mark.unit

_ISSUER = "https://oidc.example/realms/imx"


def _handshake(client_context, server_context, hostname):
    """Exercise certificate validation without opening a network socket."""
    incoming, outgoing = ssl.MemoryBIO(), ssl.MemoryBIO()
    server_incoming, server_outgoing = ssl.MemoryBIO(), ssl.MemoryBIO()
    client = client_context.wrap_bio(incoming, outgoing, server_hostname=hostname)
    server = server_context.wrap_bio(server_incoming, server_outgoing, server_side=True)
    complete = set()
    for _ in range(10):
        for connection in (client, server):
            if connection not in complete:
                try:
                    connection.do_handshake()
                    complete.add(connection)
                except ssl.SSLWantReadError:
                    pass
        server_incoming.write(outgoing.read())
        incoming.write(server_outgoing.read())
        if len(complete) == 2:
            return
    pytest.fail("TLS handshake did not complete")


@pytest.fixture
def provider(tmp_path, monkeypatch):
    key = rsa.generate_private_key(public_exponent=65537, key_size=2048)
    name = x509.Name([x509.NameAttribute(NameOID.COMMON_NAME, "oidc.example")])
    now = datetime.now(UTC)
    certificate = (
        x509.CertificateBuilder()
        .subject_name(name)
        .issuer_name(name)
        .public_key(key.public_key())
        .serial_number(x509.random_serial_number())
        .not_valid_before(now - timedelta(minutes=1))
        .not_valid_after(now + timedelta(days=1))
        .add_extension(x509.BasicConstraints(ca=True, path_length=None), critical=True)
        .add_extension(x509.SubjectAlternativeName([x509.DNSName("oidc.example")]), critical=False)
        .add_extension(x509.SubjectKeyIdentifier.from_public_key(key.public_key()), critical=False)
        .add_extension(x509.AuthorityKeyIdentifier.from_issuer_public_key(key.public_key()), critical=False)
        .add_extension(x509.KeyUsage(True, False, True, False, False, True, True, False, False), critical=True)
        .sign(key, hashes.SHA256())
    )
    ca_file, key_file = tmp_path / "ca.pem", tmp_path / "key.pem"
    ca_file.write_bytes(certificate.public_bytes(serialization.Encoding.PEM))
    key_file.write_bytes(
        key.private_bytes(serialization.Encoding.PEM, serialization.PrivateFormat.PKCS8, serialization.NoEncryption())
    )
    server_context = ssl.SSLContext(ssl.PROTOCOL_TLS_SERVER)
    server_context.load_cert_chain(ca_file, key_file)
    monkeypatch.setenv("SSL_CERT_FILE", str(ca_file))
    monkeypatch.setenv("SSL_CERT_DIR", str(tmp_path))
    state: dict[str, Any] = {
        "metadata": {"jwks_uri": f"{_ISSUER}/keys"},
        "status": 200,
        "token": jwt.encode({"sub": "test-user"}, key, algorithm="RS256", headers={"kid": "test-key"}),
        "contexts": [],
        "key_requests": [],
    }
    public_jwk = RSAAlgorithm.to_jwk(key.public_key(), as_dict=True)
    public_jwk.update(kid="test-key", use="sig")
    sync_client, async_client = httpx.Client, httpx.AsyncClient

    def client_factory(client_type, **kwargs):
        context = kwargs["verify"]
        state["contexts"].append(context)

        def respond(request):
            try:
                _handshake(context, server_context, request.url.host)
            except ssl.SSLError as exc:
                raise httpx.ConnectError("Certificate verification failed", request=request) from exc
            data = [{"username": "alice"}] if request.url.path.startswith("/admin/") else state["metadata"]
            return httpx.Response(state["status"], json=data)

        return client_type(transport=httpx.MockTransport(respond), **kwargs)

    def https_open(handler, request):
        context = handler._context
        state["key_requests"].append(request.full_url)
        try:
            _handshake(context, server_context, urlsplit(request.full_url).hostname)
        except ssl.SSLError as exc:
            raise URLError(exc) from exc
        response: Any = addinfourl(
            io.BytesIO(json.dumps({"keys": [public_jwk]}).encode()), Message(), request.full_url, code=200
        )
        response.msg = "OK"
        return response

    monkeypatch.setattr(httpx, "Client", lambda **kwargs: client_factory(sync_client, **kwargs))
    monkeypatch.setattr(httpx, "AsyncClient", lambda **kwargs: client_factory(async_client, **kwargs))
    monkeypatch.setattr("urllib.request.HTTPSHandler.https_open", https_open)
    get_jwks_client.cache_clear()
    yield state
    get_jwks_client.cache_clear()


def test_oidc_discovery_and_signing_keys_trust_configured_ca(provider):
    client = get_jwks_client(_ISSUER)
    assert client.get_signing_key_from_jwt(provider["token"]).key_id == "test-key"
    assert client.ssl_context is provider["contexts"][0]
    assert client.ssl_context.check_hostname
    assert client.ssl_context.verify_mode == ssl.CERT_REQUIRED
    assert client.ssl_context.minimum_version >= ssl.TLSVersion.TLSv1_2


def test_oidc_rejects_untrusted_certificate_without_fallback(provider, monkeypatch):
    monkeypatch.delenv("SSL_CERT_FILE")
    with pytest.raises(jwt.PyJWKClientConnectionError, match="discovery metadata"):
        get_jwks_client(_ISSUER)
    assert provider["key_requests"] == []


def test_oidc_rejects_signing_keys_with_wrong_certificate_hostname(provider):
    provider["metadata"]["jwks_uri"] = "https://wrong.example/keys"
    with pytest.raises(jwt.PyJWKClientConnectionError):
        get_jwks_client(_ISSUER).get_signing_key_from_jwt(provider["token"])


def test_oidc_rejects_cleartext_discovery():
    with pytest.raises(jwt.PyJWKClientConnectionError, match="issuer must use HTTPS"):
        get_jwks_client("http://oidc.example/realms/imx")


def test_oidc_rejects_cleartext_signing_keys(provider):
    provider["metadata"]["jwks_uri"] = "http://oidc.example/keys"
    with pytest.raises(jwt.PyJWKClientConnectionError, match="signing keys must use HTTPS"):
        get_jwks_client(_ISSUER)


def test_oidc_missing_discovery_uses_verified_legacy_keys(provider):
    provider["status"] = 404
    assert get_jwks_client(_ISSUER).get_signing_key_from_jwt(provider["token"]).key_id == "test-key"
    assert provider["key_requests"] == [f"{_ISSUER}/.well-known/jwks.json"]


@pytest.mark.parametrize("metadata", [{}, {"jwks_uri": None}, []])
def test_oidc_rejects_invalid_discovery_metadata(provider, metadata):
    provider["metadata"] = metadata
    with pytest.raises(jwt.PyJWKClientConnectionError):
        get_jwks_client(_ISSUER)


def test_keycloak_users_trust_configured_ca(provider):
    request = Request({"type": "http", "headers": [(b"authorization", b"Bearer test-token")]})
    users = asyncio.run(get_keycloak_users(request, ["all"], Settings(oidc_issuer=_ISSUER)))
    assert users == [{"username": "alice"}]


def test_keycloak_users_reject_untrusted_certificate(provider, monkeypatch):
    monkeypatch.delenv("SSL_CERT_FILE")
    request = Request({"type": "http", "headers": [(b"authorization", b"Bearer test-token")]})
    with pytest.raises(HTTPException):
        asyncio.run(get_keycloak_users(request, ["all"], Settings(oidc_issuer=_ISSUER)))
