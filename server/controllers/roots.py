from fastapi import HTTPException, Request

from api.taxii import discovery


async def get_root_url_from_name(conf: dict, req: Request, root: str) -> str:
    discovery_res: dict = await discovery(conf, req)
    api_root_urls: list = discovery_res.get("api_roots", [])

    for url in api_root_urls:
        split_str: list = url.split("/")

        target_i: int = 1
        if split_str[len(split_str) - 1] == "":
            target_i = 2

        if split_str[len(split_str) - target_i] == root:
            return url
    raise HTTPException(status_code=404, detail="TAXII root not found")


def get_name_from_url(root_url: str) -> str:
    split_url = root_url.split("/")
    name = split_url[len(split_url) - 1]
    if name == "" or name == "/":
        name = split_url[len(split_url) - 2]

    return name
