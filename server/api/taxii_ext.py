from typing import Any

from fastapi import HTTPException, Request

from api.http import request
from api.taxii import TaxiiAuth, _get_headers, get_taxii_auth


async def _request(method: str, url: str, conf: dict, req: Request, payload: dict[str, Any] | None = None) -> dict:
    headers: dict[str, str] = await _get_headers(conf, req)
    taxii_auth: TaxiiAuth = await get_taxii_auth(conf, req)

    return await request(
        method=method, url=url, auth=taxii_auth.auth, verify=taxii_auth.verify, headers=headers, json=payload
    )


def _get_ext_version(conf: dict) -> str:
    if "ext_version" not in conf:
        raise HTTPException(status_code=404, detail="Ext version not found.")
    return conf["ext_version"]


async def search(conf: dict, req: Request) -> dict:
    ext_version: str = _get_ext_version(conf)

    url = f"{conf['url']}/ext/{ext_version}/search"

    return await _request("get", url, conf, req)
