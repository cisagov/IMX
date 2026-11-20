from unittest.mock import AsyncMock

import pytest
from pydantic import SecretStr

import controllers.healthchecks as hc_controller
import cron.healthchecks as hc_cron
from auth import auth_healthcheck
from startup.env import Settings

pytestmark = pytest.mark.unit


def _settings(**overrides) -> Settings:
    base = Settings(
        app_name="test-hc",
        app_env="test",
        auth_mode="none",
        cron_enabled=False,
        oidc_provider="none",
        vt_enabled=False,
        a1_enabled=False,
        misp_enabled=False,
        healthcheck_email=False,
        config={"taxii_servers": {"default": {"url": "https://taxii.example"}}},
    )
    return base.model_copy(update=overrides)


def test_run_guards_require_enabled_and_credentials() -> None:
    disabled = _settings()
    assert not hc_controller._run_vt(disabled)
    assert not hc_controller._run_a1(disabled)
    assert not hc_controller._run_misp(disabled)
    assert not hc_controller._run_smtp(disabled)

    enabled = _settings(
        vt_enabled=True,
        vt_url="https://vt.example",
        vt_key=SecretStr("dGVzdA=="),
        a1_enabled=True,
        a1_url="https://a1.example",
        a1_user="user",
        a1_pass=SecretStr("pass"),
        misp_enabled=True,
        misp_url="https://misp.example",
        misp_key=SecretStr("misp-key"),
        smtp_host="smtp.example",
        smtp_from="noreply@example.com",
        healthcheck_email=True,
        healthcheck_to="ops@example.com",
    )
    assert hc_controller._run_vt(enabled)
    assert hc_controller._run_a1(enabled)
    assert hc_controller._run_misp(enabled)
    assert hc_controller._run_smtp(enabled)

    # _run_smtp_on_fail only triggers outside startup when there is at least one failure
    assert not hc_controller._run_smtp_on_fail(enabled, {"fail": ["db"]}, startup=True)
    assert not hc_controller._run_smtp_on_fail(enabled, {"fail": []}, startup=False)
    assert hc_controller._run_smtp_on_fail(enabled, {"fail": ["db"]}, startup=False)


@pytest.mark.asyncio
async def test_start_healthchecks_collects_all_service_statuses(monkeypatch: pytest.MonkeyPatch) -> None:
    logged: list[dict] = []
    monkeypatch.setattr(hc_controller, "db_healthcheck", AsyncMock(return_value=200))
    monkeypatch.setattr(hc_controller, "auth_healthcheck", AsyncMock(return_value=204))
    monkeypatch.setattr(hc_controller, "vt_healthcheck", AsyncMock(return_value=200))
    monkeypatch.setattr(hc_controller, "a1_healthcheck", AsyncMock(return_value=500))
    monkeypatch.setattr(hc_controller, "misp_healthcheck", AsyncMock(return_value=200))
    monkeypatch.setattr(hc_controller, "taxii_healthcheck", AsyncMock(return_value=500))
    monkeypatch.setattr(hc_controller, "log_healthcheck", lambda _s, res: logged.append(res))

    cfg = _settings(
        vt_enabled=True,
        vt_url="https://vt.example",
        vt_key=SecretStr("dGVzdA=="),
        a1_enabled=True,
        a1_url="https://a1.example",
        a1_user="user",
        a1_pass=SecretStr("pass"),
        misp_enabled=True,
        misp_url="https://misp.example",
        misp_key=SecretStr("misp-key"),
    )

    await hc_controller.start_healthchecks(startup=True, app_settings=cfg)

    assert len(logged) == 1
    assert logged[0] == {
        "success": ["db", "vt", "misp"],
        "n/a": ["auth+none"],
        "fail": ["a1", "taxii+default"],
    }


@pytest.mark.asyncio
async def test_auth_healthcheck_handles_none_basic_and_oidc_errors(monkeypatch: pytest.MonkeyPatch) -> None:
    assert await auth_healthcheck(_settings(auth_mode="none")) == 0
    assert await auth_healthcheck(_settings(auth_mode="basic")) == 0

    monkeypatch.setattr("auth.oidc.healthcheck", AsyncMock(side_effect=RuntimeError("boom")))
    assert await auth_healthcheck(_settings(auth_mode="oidc")) == 500


@pytest.mark.asyncio
async def test_cron_healthcheck_and_smtp_jobs_log_outcomes(monkeypatch: pytest.MonkeyPatch) -> None:
    cron_logs: list[tuple[str, str]] = []
    monkeypatch.setattr(hc_cron, "log_cron", lambda job_name, status, **_kwargs: cron_logs.append((job_name, status)))
    monkeypatch.setattr(hc_cron, "start_healthchecks", AsyncMock())
    monkeypatch.setattr(hc_cron, "send_email", AsyncMock())

    cfg = _settings(healthcheck_to="ops@example.com")
    await hc_cron.run_healthchecks(cfg)
    await hc_cron.run_smtp(cfg)

    monkeypatch.setattr(hc_cron, "start_healthchecks", AsyncMock(side_effect=RuntimeError("hc fail")))
    monkeypatch.setattr(hc_cron, "send_email", AsyncMock(side_effect=RuntimeError("smtp fail")))
    await hc_cron.run_healthchecks(cfg)
    await hc_cron.run_smtp(cfg)

    assert cron_logs == [
        ("healthcheck", "success"),
        ("smtp_check", "success"),
        ("healthcheck", "failed"),
        ("smtp_check", "failed"),
    ]
