from fastapi import FastAPI
from fastapi.middleware.cors import CORSMiddleware

from startup.env import Settings, settings


def setup_cors(app: FastAPI, app_settings: Settings = settings) -> None:
    app.add_middleware(
        CORSMiddleware,
        allow_origins=app_settings.allowed_origins,
        allow_credentials=True,
        allow_methods=["*"],
        allow_headers=["*"],
        expose_headers=["X-TAXII-Date-Added-Last"],
    )
