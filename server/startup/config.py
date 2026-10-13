import json
import os
from pathlib import Path
from typing import Any

# Base directory for resolving relative config paths
_BASE_DIR = Path(__file__).resolve().parent.parent


def load_custom_config(config_path: str | Path | None = None) -> tuple[dict[str, Any], str | None]:
    """Load private configuration, falling back to the repository's example.

    Explicit paths and existing private files must be valid. The example is
    used only when no configuration path or private file is available.

    Returns:
        tuple[dict[str, Any], str | None]: The custom configuration mapping and the resolved file path,
        or ({}, None) if no config file is found.
    """
    explicit = str(config_path).strip() if config_path else os.getenv("CONFIG_PATH", "").strip()
    if explicit:
        target = Path(explicit).expanduser()
        if not target.is_file():
            raise FileNotFoundError(f"Configuration file specified by CONFIG_PATH does not exist: '{explicit}'")
        candidates = [target]
    else:
        candidates = [
            Path("config.json"),
            _BASE_DIR / "config.json",
            _BASE_DIR.parent / "config.json",
            _BASE_DIR.parent / "config.json.example",
        ]

    for candidate in candidates:
        if not candidate.is_file():
            continue

        try:
            content = candidate.read_text(encoding="utf-8")
        except Exception as exc:
            raise ValueError(f"Could not read configuration file '{candidate}': {exc}") from exc

        try:
            parsed = json.loads(content)
        except json.JSONDecodeError as exc:
            raise ValueError(
                f"Invalid JSON in configuration file '{candidate}' at line {exc.lineno}, column {exc.colno}: {exc.msg}"
            ) from exc

        if not isinstance(parsed, dict):
            raise ValueError(
                f"Configuration file '{candidate}' must contain a JSON object, got {type(parsed).__name__}"
            )

        # If user scoped configuration under 'custom_config', extract that section.
        custom_data = parsed.get("custom_config")
        if not isinstance(custom_data, dict):
            custom_data = parsed

        return custom_data, str(candidate.resolve())

    return {}, None
