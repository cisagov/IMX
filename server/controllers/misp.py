from fastapi import Request

from api.misp import get_misp_event
from startup.env import Settings


async def retrieve_misp_event(indicators: list, settings: Settings, req: Request) -> list:
    return await get_misp_event(indicators, settings, req)
