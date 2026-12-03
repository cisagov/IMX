import base64
import datetime
import logging
import ssl
from pathlib import Path

import httpx
import pytest
from cryptography import x509
from cryptography.hazmat.primitives import hashes, serialization
from cryptography.hazmat.primitives.asymmetric import rsa
from cryptography.hazmat.primitives.serialization import pkcs12
from cryptography.x509.oid import NameOID
from fastapi import HTTPException
from starlette.requests import Request

import api.http as http_api
from api.admin import permissions as admin_permissions
from api.http import build_pkcs12_ssl_context
from api.taxii import TaxiiAuth, discovery, get_taxii_auth
from api.taxii_ext import search as taxii_ext_search

pytestmark = pytest.mark.unit


def _generate_pkcs12_b64(
    password: str | None = "p12-pass",
    *,
    include_intermediate: bool = False,
    include_key: bool = True,
) -> str:
    now = datetime.datetime.now(datetime.UTC)
    leaf_key = rsa.generate_private_key(public_exponent=65537, key_size=2048)

    additional_certs: list[x509.Certificate] | None = None
    issuer_name = x509.Name([x509.NameAttribute(NameOID.COMMON_NAME, "imx-client.example")])
    signing_key = leaf_key

    if include_intermediate:
        ca_key = rsa.generate_private_key(public_exponent=65537, key_size=2048)
        ca_name = x509.Name([x509.NameAttribute(NameOID.COMMON_NAME, "imx-ca.example")])
        ca_cert = (
            x509.CertificateBuilder()
            .subject_name(ca_name)
            .issuer_name(ca_name)
            .public_key(ca_key.public_key())
            .serial_number(x509.random_serial_number())
            .not_valid_before(now - datetime.timedelta(minutes=5))
            .not_valid_after(now + datetime.timedelta(days=1))
            .add_extension(x509.BasicConstraints(ca=True, path_length=None), critical=True)
            .sign(ca_key, hashes.SHA256())
        )
        issuer_name = ca_name
        signing_key = ca_key
        additional_certs = [ca_cert]

    leaf_name = x509.Name([x509.NameAttribute(NameOID.COMMON_NAME, "imx-client.example")])
    leaf_cert = (
        x509.CertificateBuilder()
        .subject_name(leaf_name)
        .issuer_name(issuer_name)
        .public_key(leaf_key.public_key())
        .serial_number(x509.random_serial_number())
        .not_valid_before(now - datetime.timedelta(minutes=5))
        .not_valid_after(now + datetime.timedelta(days=1))
        .sign(signing_key, hashes.SHA256())
    )

    encryption: serialization.KeySerializationEncryption = (
        serialization.BestAvailableEncryption(password.encode("utf-8")) if password else serialization.NoEncryption()
    )
    raw_p12 = pkcs12.serialize_key_and_certificates(
        name=b"imx-test",
        key=leaf_key if include_key else None,
        cert=leaf_cert,
        cas=additional_certs,
        encryption_algorithm=encryption,
    )
    return base64.b64encode(raw_p12).decode("ascii")


@pytest.fixture(autouse=True)
def _clear_ssl_context_cache():
    http_api._PKCS12_SSL_CONTEXT_CACHE.clear()
    yield
    http_api._PKCS12_SSL_CONTEXT_CACHE.clear()


@pytest.mark.asyncio
async def test_get_taxii_auth_cert_builds_cached_ssl_context_and_cleans_up_temp_file(
    tmp_path: Path, monkeypatch: pytest.MonkeyPatch
) -> None:
    monkeypatch.setenv("TMPDIR", str(tmp_path))
    p12_b64 = _generate_pkcs12_b64(password="s3cr3t!", include_intermediate=True)
    # Include line breaks to mirror MIME-wrapped base64 configs.
    wrapped_b64 = "\n".join(p12_b64[i : i + 64] for i in range(0, len(p12_b64), 64))

    conf = {"auth": "cert", "pkcs12": wrapped_b64, "password": "s3cr3t!", "ssl": True}
    first = await get_taxii_auth(conf)
    second = await get_taxii_auth(conf)

    assert isinstance(first, TaxiiAuth)
    assert first.auth is None
    assert isinstance(first.verify, ssl.SSLContext)
    assert first.verify is second.verify
    assert first.verify.verify_mode == ssl.CERT_REQUIRED
    assert first.verify.check_hostname is True
    assert list(tmp_path.iterdir()) == []


@pytest.mark.asyncio
async def test_get_taxii_auth_cert_respects_ssl_false_and_empty_password() -> None:
    p12_b64 = _generate_pkcs12_b64(password=None)

    no_verify = await get_taxii_auth({"auth": "cert", "pkcs12": p12_b64, "password": "", "ssl": False})
    with_verify = await get_taxii_auth({"auth": "cert", "pkcs12": p12_b64, "ssl": True})

    assert no_verify.auth is None
    assert isinstance(no_verify.verify, ssl.SSLContext)
    assert no_verify.verify.verify_mode == ssl.CERT_NONE
    assert no_verify.verify.check_hostname is False
    assert isinstance(with_verify.verify, ssl.SSLContext)
    assert with_verify.verify is not no_verify.verify


@pytest.mark.asyncio
async def test_get_taxii_auth_ignores_pkcs12_when_auth_is_not_cert() -> None:
    result = await get_taxii_auth({"auth": "none", "pkcs12": "not-valid-base64", "ssl": True})
    assert result == TaxiiAuth(auth=None, verify=True)


@pytest.mark.asyncio
@pytest.mark.parametrize(
    ("conf", "expected_detail"),
    [
        ({"auth": "cert"}, "Missing PKCS#12 certificate for TAXII server"),
        ({"auth": "cert", "pkcs12": "   "}, "Missing PKCS#12 certificate for TAXII server"),
        ({"auth": "cert", "pkcs12": "abc", "password": 1234}, "Invalid PKCS#12 password for TAXII server"),
        ({"auth": "cert", "pkcs12": "!!!not-base64!!!"}, "Invalid PKCS#12 certificate configuration for TAXII server"),
    ],
)
async def test_get_taxii_auth_cert_rejects_invalid_config(conf: dict, expected_detail: str) -> None:
    with pytest.raises(HTTPException) as exc_info:
        await get_taxii_auth(conf)
    assert exc_info.value.status_code == 500
    assert exc_info.value.detail == expected_detail


@pytest.mark.asyncio
async def test_get_taxii_auth_cert_wrong_password_does_not_leak_secrets(caplog: pytest.LogCaptureFixture) -> None:
    secret_password = "super-sensitive-password"
    p12_b64 = _generate_pkcs12_b64(password=secret_password)

    with caplog.at_level(logging.ERROR, logger="imx.console"):
        with pytest.raises(HTTPException) as exc_info:
            await get_taxii_auth({"auth": "cert", "pkcs12": p12_b64, "password": "wrong-password"})

    assert exc_info.value.status_code == 500
    assert exc_info.value.detail == "Invalid PKCS#12 certificate configuration for TAXII server"
    assert secret_password not in exc_info.value.detail
    assert p12_b64 not in exc_info.value.detail
    assert any("TaxiiCertError" in rec.message and "Details:" in rec.message for rec in caplog.records)
    assert all(secret_password not in rec.message and p12_b64 not in rec.message for rec in caplog.records)


def test_build_pkcs12_ssl_context_rejects_bundle_without_private_key() -> None:
    cert_only_b64 = _generate_pkcs12_b64(password="pass", include_key=False)
    with pytest.raises(ValueError, match="both a certificate and a private key"):
        build_pkcs12_ssl_context(cert_only_b64, "pass")


@pytest.mark.asyncio
async def test_taxii_admin_and_ext_pass_ssl_context_to_httpx_client(monkeypatch: pytest.MonkeyPatch) -> None:
    p12_b64 = _generate_pkcs12_b64(password="pass")
    seen_verifies: list[object] = []
    real_client = httpx.AsyncClient
    transport = httpx.MockTransport(lambda _req: httpx.Response(200, json={"ok": True}))

    def capture_client(**kwargs):
        seen_verifies.append(kwargs.get("verify"))
        return real_client(transport=transport, **kwargs)

    monkeypatch.setattr(http_api.httpx, "AsyncClient", capture_client)

    conf = {
        "url": "https://taxii.example/taxii/v2.1-os",
        "auth": "cert",
        "pkcs12": p12_b64,
        "password": "pass",
        "ssl": True,
        "admin_version": "v1.0",
        "ext_version": "v1.0",
    }
    req = Request({"type": "http", "headers": []})

    assert await discovery(conf, None) == {"ok": True}
    assert await admin_permissions(conf, req) == {"ok": True}
    assert await taxii_ext_search(conf, req) == {"ok": True}

    assert len(seen_verifies) == 3
    assert all(isinstance(v, ssl.SSLContext) for v in seen_verifies)
    assert seen_verifies[0] is seen_verifies[1] is seen_verifies[2]
