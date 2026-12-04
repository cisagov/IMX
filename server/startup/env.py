from functools import lru_cache
from pathlib import Path
from typing import Any, Literal

from pydantic import Field, SecretStr
from pydantic_settings import BaseSettings, SettingsConfigDict

from startup.config import load_custom_config

# Base directory for resolving relative paths (e.g., locating .env files)
_BASE_DIR = Path(__file__).resolve().parent.parent


class Settings(BaseSettings):
    # --- Basic Configuration ---
    app_name: str = Field(
        default="IMX API",
        description="Name of the application",
    )
    app_env: Literal["dev", "staging", "prod", "test"] = Field(
        default="dev",
        description="Current deployment environment",
    )
    debug: bool = Field(
        default=False,
        description="Toggle debug mode and verbose logging",
    )
    host: str = Field(
        default="0.0.0.0",
        description="Bind host address",
    )
    admin_role: str = Field(
        default="imx-admin",
        description="Role for Admin use",
    )
    port: int = Field(
        default=8000,
        ge=1,
        le=65535,
        description="Bind port number",
    )

    # --- CORS Configuration ---
    allowed_origins: list[str] = Field(
        default=["*"],
        description="List of allowed CORS origins",
    )

    # --- Authentication Configuration ---
    auth_mode: Literal["none", "basic", "oidc"] = Field(
        default="none",
        description="Active authentication provider ('none', 'basic', or 'oidc')",
    )

    # Basic Auth (Container / Local testing)
    basic_auth_username: str = Field(
        default="admin",
        description="Username for HTTP Basic authentication",
    )
    basic_auth_password: SecretStr = Field(
        default=SecretStr("admin"),
        description="Password for HTTP Basic authentication",
    )

    # OIDC Auth
    oidc_provider: Literal["none", "keycloak", "cognito"] = Field(
        default="none",
        description="Provider of OIDC, used to determine differences between providers",
    )
    oidc_issuer: str = Field(
        default="",
        description="OIDC issuer URL (e.g., https://auth.example.com/realms/myrealm)",
    )
    oidc_client_id: str = Field(
        default="",
        description="OIDC client ID / audience expected in tokens",
    )
    oidc_client_secret: SecretStr = Field(
        default=SecretStr(""),
        description="OIDC client secret used for service-account Keycloak API requests",
    )
    oidc_algorithms: list[str] = Field(
        default=["RS256"],
        description="Allowed JWT algorithms for OIDC validation",
    )
    oidc_ssl: bool = Field(
        default=True,
        description="Whether to validate OIDC SSL certificates.",
    )

    # --- Logging Configuration ---
    log_level: Literal["DEBUG", "INFO", "WARNING", "ERROR", "CRITICAL"] = Field(
        default="INFO",
        description="Application logging level",
    )
    logger: Literal["none"] = Field(
        default="none",
        description="Active logging destination / backend ('none' for console stdout)",
    )
    logger_retention: int = Field(
        default=90,
        ge=1,
        le=365,
        description="Number of days to retain logs if manual retention is required",
    )
    logger_user: str = Field(
        default="",
        description="Username for logger authentication",
    )
    logger_pass: SecretStr = Field(
        default=SecretStr(""),
        description="Password for logger authentication",
    )

    # --- Cron Configuration ---
    cron_enabled: bool = Field(
        default=True,
        description="Enable or disable background tasks",
    )
    cron_heartbeat_interval: int = Field(
        default=60,
        ge=1,
        description="Interval in seconds for the heartbeat cron job",
    )
    cron_healthcheck_interval: int = Field(
        default=3600,
        ge=1,
        description="Interval in seconds for the healthcheck cron job",
    )

    # --- Database Configuration ---
    db: Literal["elasticsearch", "opensearch"] = Field(
        default="opensearch",
        description="Database type to use",
    )
    db_url: str = Field(
        default="http://opensearch:9200",
        description="Base URL for the database",
    )
    db_user: str = Field(
        default="admin",
        description="Username for database authentication",
    )
    db_pass: SecretStr = Field(
        default=SecretStr(""),
        description="Password for database authentication",
    )

    # --- Dashboard Configuration ---
    dashboard: Literal["kibana", "opensearch"] = Field(
        default="opensearch",
        description="Dashboard type to use",
    )
    dashboard_url: str = Field(
        default="",
        description="Base URL for the dashboard",
    )
    dashboard_user: str = Field(
        default="",
        description="Username for dashboard authentication",
    )
    dashboard_pass: SecretStr = Field(
        default=SecretStr(""),
        description="Password for dashboard authentication",
    )

    # --- Analyst1 Configuration ---
    a1_enabled: bool = Field(
        default=False,
        description="Whether Analyst1 Integration is enabled or not",
    )
    a1_url: str = Field(
        default="",
        description="Base URL for the A1",
    )
    a1_user: str = Field(
        default="",
        description="Username for A1 authentication",
    )
    a1_pass: SecretStr = Field(
        default=SecretStr(""),
        description="Password for A1 authentication",
    )
    a1_search_by_id: bool = Field(
        default=False,
        description="Whether to enable searching for A1 based off an ID",
    )
    a1_ssl: bool = Field(
        default=True,
        description="Whether to validate A1 SSL certificates.",
    )

    # --- MISP Configuration ---
    misp_enabled: bool = Field(
        default=False,
        description="Whether MISP Integration is enabled or not",
    )
    misp_url: str = Field(
        default="",
        description="Base URL (host) for the MISP;",
    )
    misp_key: SecretStr = Field(
        default=SecretStr(""),
        description="API Key generated for MISP",
    )
    misp_ssl: bool = Field(
        default=True,
        description="Whether to validate MISP SSL certificates.",
    )

    # --- VirusTotal Configuration ---
    vt_enabled: bool = Field(
        default=False,
        description="Whether Virus Total Integration is enabled or not",
    )
    vt_url: str = Field(
        default="https://www.virustotal.com",
        description="Base URL (host) for the VT; /api/v3 is appended",
    )
    vt_key: SecretStr = Field(
        default=SecretStr(""),
        description="Base64-encoded key for VT authentication",
    )
    vt_ssl: bool = Field(
        default=True,
        description="Whether to validate VT SSL certificates.",
    )

    # --- SMTP Configuration ---
    smtp_host: str = Field(
        default="",
        description="Base URL for the dashboard",
    )
    smtp_port: int = Field(
        default=25,
        ge=1,
        le=65535,
        description="Bind smtp port number",
    )
    smtp_ssl: bool = Field(
        default=True,
        description="Whether to validate OIDC SSL certificates.",
    )
    smtp_from: str = Field(
        default="",
        description="Base URL for the dashboard",
    )
    smtp_user: str = Field(
        default="",
        description="Username for smtp authentication",
    )
    smtp_pass: SecretStr = Field(
        default=SecretStr(""),
        description="Password for smtp authentication",
    )

    # --- Payload / Request Size Limits ---
    max_request_size: int = Field(
        default=10_485_760,
        ge=1,
        description="Global fallback maximum request payload size in bytes (default 10MB)",
    )
    max_json_size: int = Field(
        default=1_048_576,
        ge=1,
        description="Maximum JSON request payload size in bytes (default 1MB)",
    )
    max_identify_json_size: int = Field(
        default=25_165_824,
        ge=1,
        description="Maximum JSON request payload size in bytes for the identify-stix text routes (default 24MB)",
    )
    max_upload_size: int = Field(
        default=52_428_800,
        ge=1,
        description="Maximum multipart form and document upload size in bytes (default 50MB)",
    )
    max_text_upload_size: int = Field(
        default=262_144_000,
        ge=1,
        description="Maximum text file size in bytes the client uploads to identify-stix in chunks (default 250MB)",
    )

    # --- JSON Configuration File ---
    config_path: str | None = Field(
        default=None,
        description="Explicit path to JSON configuration file",
    )
    config_file_loaded: str | None = Field(
        default=None,
        description="Resolved path of JSON configuration file loaded at startup, if found",
    )
    config: dict[str, Any] = Field(
        default_factory=dict,
        description="Arbitrary nested custom configuration loaded from config.json",
    )

    # --- Healthcheck Configuration ---
    healthcheck_enabled: bool = Field(
        default=True,
        description="Whether healthchecks are enabled",
    )
    healthcheck_email: bool = Field(
        default=False,
        description="Whether to alert on healthcheck failure",
    )
    healthcheck_to: str | None = Field(
        default=None,
        description="String of email addresses to send email to if healthcheck_email enabled",
    )

    model_config = SettingsConfigDict(
        env_file=(
            _BASE_DIR.parent / ".env",
            _BASE_DIR.parent / ".env.local",
            _BASE_DIR / ".env",
            _BASE_DIR / ".env.local",
        ),
        env_file_encoding="utf-8",
        case_sensitive=False,
        extra="ignore",
    )

    def model_post_init(self, context: Any) -> None:
        super().model_post_init(context)
        if not self.config:
            loaded_data, loaded_file = load_custom_config(self.config_path)
            self.config = loaded_data
            self.config_file_loaded = loaded_file

    @property
    def is_production(self) -> bool:
        return self.app_env == "prod"


@lru_cache
def get_settings() -> Settings:
    return Settings()


settings = get_settings()
