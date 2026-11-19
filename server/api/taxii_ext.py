from typing import Any

import httpx
from fastapi import HTTPException, Request

from api.http import request
from api.taxii import _get_auth, _get_headers, _get_verify


async def _request(method: str, url: str, conf: dict, req: Request, payload: dict[str, Any] | None = None) -> dict:
    headers: dict[str, str] = await _get_headers(conf, req)
    auth: httpx.Auth | None = await _get_auth(conf, req)
    verify: bool = _get_verify(conf)

    return await request(method=method, url=url, auth=auth, verify=verify, headers=headers, json=payload)


def _get_ext_version(conf: dict) -> str:
    if "ext_version" not in conf:
        raise HTTPException(status_code=404, detail="Ext version not found.")
    return conf["ext_version"]


async def search(conf: dict, req: Request) -> dict:
    ext_version: str = _get_ext_version(conf)

    url = f"{conf['url']}/ext/{ext_version}/search"

    return await _request("get", url, conf, req)
