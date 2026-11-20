from datetime import UTC, datetime
from typing import Any, Literal, overload

import httpx
from pydantic import BaseModel

from db.http import request
from startup.env import settings


class OpenSearchParams(BaseModel):
    index: str | None = None
    user: str | None = None
    doc_id: str | None = None
    doc: dict[str, Any] | None = None
    repo_name: str | None = None
    query_data: dict[str, Any] | None = None
    from_: int | None = None
    size: int | None = None
    sort: str | list[dict[str, Any]] | None = None


class AggregateDocsResponse(BaseModel):
    status: int
    status_resp: dict[str, Any] | None = None
    date_resp: dict[str, Any] | None = None


class OpenSearchClient:
    def __init__(self):
        self._base_url = settings.db_url
        self._auth: httpx.Auth = httpx.BasicAuth(
            settings.db_user,
            settings.db_pass.get_secret_value(),
        )

    @overload
    async def _request(
        self,
        method: str,
        path: str,
        params: dict[str, Any] | None = None,
        json_data: dict[str, Any] | None = None,
        allow_empty: Literal[False] | None = False,
    ) -> dict: ...

    @overload
    async def _request(
        self,
        method: str,
        path: str,
        params: dict[str, Any] | None = None,
        json_data: dict[str, Any] | None = None,
        allow_empty: bool | None = False,
    ) -> dict | None: ...

    async def _request(
        self,
        method: str,
        path: str,
        params: dict[str, Any] | None = None,
        json_data: dict[str, Any] | None = None,
        allow_empty: bool | None = False,
    ) -> dict | None:
        url = f"{self._base_url.rstrip('/')}/{path.lstrip('/')}"
        headers = {"Content-Type": "application/json"}
        return await request(
            method=method,
            url=url,
            headers=headers,
            auth=self._auth,
            params=params,
            json=json_data,
            allow_empty=allow_empty,
        )

    async def check(self) -> dict:
        return await self._request("GET", "")

    async def create_index(self, index: str) -> dict:
        return await self._request("PUT", f"/{index}")

    async def create_snapshot_repo(self, repo_name: str) -> dict:
        data: dict = {
            "type": "fs",
            "settings": {"location": "/opt/snapshots"},
        }
        return await self._request("POST", f"_snapshot/{repo_name}", json_data=data)

    async def delete_doc(self, index: str, doc_id: str) -> dict:
        return await self._request("DELETE", f"/{index}/_doc/{doc_id}")

    async def delete_index(self, index: str) -> dict:
        return await self._request("DELETE", f"/{index}")

    async def get_aliases(self) -> dict:
        return await self._request("GET", "_aliases")

    async def get_all_docs(self, index: str) -> dict:
        data: dict = {"size": 50, "query": {"match_all": {}}}
        return await self._request("GET", f"/{index}*/_search", json_data=data)

    async def get_doc(self, index: str, doc_id: str) -> dict:
        return await self._request("GET", f"/{index}/_source/{doc_id}")

    async def get_index(self, index: str) -> dict:
        return await self._request("GET", f"/{index}")

    async def post_doc(self, index: str, doc: dict[str, Any], doc_id: str | None = None) -> dict:
        path: str = f"/{index}/_doc/{doc_id}" if doc_id else f"/{index}/_doc"
        return await self._request("POST", path, json_data=doc)

    async def update_doc(self, index: str, doc_id: str, data: dict[str, Any]) -> dict:
        update_data: dict = {
            "doc": {
                "@updated_timestamp": datetime.now(UTC).isoformat(),
                **data,
            }
        }
        return await self._request("POST", f"/{index}/_update/{doc_id}", json_data=update_data)

    async def aggregate_docs(self, index: str, user: str) -> dict[str, Any]:
        query_status = {
            "size": 0,
            "query": {
                "bool": {
                    "must": [{"term": {"user.keyword": {"value": user}}}],
                }
            },
            "aggs": {"by_status": {"terms": {"field": "status.keyword"}}},
        }
        query_date = {
            "size": 0,
            "query": {
                "bool": {
                    "must": [
                        {"term": {"user.keyword": {"value": user}}},
                        {"range": {"@created_timestamp": {"gte": "now-30d/d", "lte": "now/d"}}},
                    ]
                }
            },
            "aggs": {"by_day": {"date_histogram": {"field": "@created_timestamp", "calendar_interval": "day"}}},
        }

        status_resp = await self._request("GET", f"/{index}/_search", json_data=query_status)
        date_resp = await self._request("GET", f"/{index}/_search", json_data=query_date)
        # _request returns decoded JSON and raises for unsuccessful HTTP responses.
        return {"status": 200, "status_resp": status_resp, "date_resp": date_resp}

    @overload
    async def search_docs(
        self,
        index: str,
        query_data: dict[str, Any],
        from_: int = 0,
        size: int = 10,
        sort: Any | None = None,
        allow_empty: Literal[False] | None = None,
    ) -> dict: ...

    @overload
    async def search_docs(
        self,
        index: str,
        query_data: dict[str, Any],
        from_: int = 0,
        size: int = 10,
        sort: Any | None = None,
        allow_empty: bool | None = None,
    ) -> dict | None: ...

    async def search_docs(
        self,
        index: str,
        query_data: dict[str, Any],
        from_: int = 0,
        size: int = 10,
        sort: list | None = None,
        allow_empty: bool | None = None,
    ) -> dict | None:
        search_data = {
            "from": from_,
            "size": size,
            "sort": sort,
            "query": {"bool": {"must": []}},
        }

        for field, value in query_data.items():
            if field == "terms":
                term = value["term"]
                search_data["query"] = {"terms": {term: value["arr"]}, "bool": {"must": []}}
            elif field == "filter":
                term = value["term"]
                search_data["query"]["bool"]["filter"] = [{"term": {term: val}} for val in value["arr"] if val]
            elif field in {"query_string", "wildcard", "term"}:
                search_data["query"]["bool"]["must"].append({field: value})
            else:
                search_data["query"]["bool"]["must"].append({"match_phrase": {field: value}})

        if not search_data["query"]["bool"]["must"] and "filter" not in search_data["query"]["bool"]:
            del search_data["query"]["bool"]
            if not search_data["query"]:
                del search_data["query"]

        return await self._request("GET", f"/{index}/_search", None, search_data, allow_empty)

    async def search_all_docs(
        self, index: str, query_data: dict[str, Any], size: int, from_: int = 0, sort: Any | None = None
    ) -> list[dict[str, Any]]:
        data = await self.search_docs(index, query_data, from_=0, size=size, sort=sort)
        all_docs = data["hits"]["hits"]
        total = data["hits"]["total"]["value"]
        iterations = (total + size - 1) // size

        for i in range(1, iterations):
            new_resp = await self.search_docs(index, query_data, from_=i * size, size=size, sort=sort)
            all_docs.extend(new_resp["hits"]["hits"])

        return all_docs

    async def search_docs_array(
        self, index: str, query_data: dict[str, Any], size: int, from_: int = 0, sort: Any | None = None
    ) -> dict:
        search_data = {
            "from": from_,
            "size": size,
            "sort": sort,
            "query": {"match": dict(query_data)},
        }
        return await self._request("GET", f"/{index}*/_search", json_data=search_data)

    async def search_all_docs_array(
        self, index: str, query_data: dict[str, Any], size: int, from_: int = 0, sort: Any | None = None
    ) -> list[dict[str, Any]]:
        data = await self.search_docs_array(index, query_data, size=size, from_=0, sort=sort)
        all_docs = data["hits"]["hits"]
        total = data["hits"]["total"]["value"]
        iterations = (total + size - 1) // size

        for i in range(1, iterations):
            new_resp = await self.search_docs_array(index, query_data, size=size, from_=i * size, sort=sort)
            all_docs.extend(new_resp["hits"]["hits"])

        return all_docs


_client = OpenSearchClient()
