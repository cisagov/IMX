from db import search_docs


async def get_misp_submissions(from_: int, users: str) -> dict:
    index: str = "misp-submissions"
    split_list: list = users.split("+")
    query_data: dict = {"terms": {"term": "user.keyword", "arr": split_list}}
    size: int = 10
    sort_obj: dict = {"@created_timestamp": "desc"}

    search_res: dict = await search_docs(index, query_data, from_=from_, size=size, sort=sort_obj)
    hits: list = search_res["hits"]["hits"]

    has_more: bool = search_res["hits"]["total"]["value"] > from_ + len(hits)
    return {"data": [hit["_source"] for hit in hits], "hasMore": has_more}
