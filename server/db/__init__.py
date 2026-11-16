import logging
from typing import Any

_logger = logging.getLogger("imx.console")

from startup.env import get_settings

from .elasticsearch import _client as _elasticsearch_client
from .opensearch import _client as _opensearch_client


def _get_db() -> Any:
    db_type = get_settings().db

    if db_type == "elasticsearch":
        return _elasticsearch_client
    if db_type == "opensearch":
        return _opensearch_client
    raise ValueError("DB not supported")


async def aggregate_docs(index: str, user: str) -> dict[str, Any]:
    return await _get_db().aggregate_docs(index, user)


async def db_healthcheck() -> int:
    try:
        await _get_db().check()
        _logger.debug("SUCCESS Healthcheck: DB")
        return 200
    except:  # noqa: E722
        _logger.debug("FAIL Healthcheck: DB")
        return 500


async def create_index(index: str) -> Any:
    return await _get_db().create_index(index)


async def create_snapshot_repo(repo_name: str) -> Any:
    return await _get_db().create_snapshot_repo(repo_name)


async def delete_doc(index: str, doc_id: str) -> Any:
    return await _get_db().delete_doc(index, doc_id)


async def delete_index(index: str) -> Any:
    return await _get_db().delete_index(index)


async def get_aliases() -> Any:
    return await _get_db().get_aliases()


async def get_all_docs(index: str) -> Any:
    return await _get_db().get_all_docs(index)


async def get_doc(index: str, doc_id: str) -> Any:
    return await _get_db().get_doc(index, doc_id)


async def get_index(index: str) -> Any:
    return await _get_db().get_index(index)


async def post_doc(index: str, doc: dict[str, Any], doc_id: str | None = None) -> Any:
    return await _get_db().post_doc(index, doc, doc_id)


async def search_all_docs(
    index: str, query_data: dict[str, Any], size: int, from_: int = 0, sort: Any | None = None
) -> Any:
    return await _get_db().search_all_docs(index, query_data, size, from_, sort)


async def search_all_docs_array(
    index: str, query_data: dict[str, Any], size: int, from_: int = 0, sort: Any | None = None
) -> Any:
    return await _get_db().search_all_docs_array(index, query_data, size, from_, sort)


async def search_docs(
    index: str,
    query_data: dict[str, Any],
    from_: int = 0,
    size: int = 10,
    sort: Any | None = None,
    allow_empty: bool | None = None,
) -> Any:
    return await _get_db().search_docs(index, query_data, from_, size, sort, allow_empty)


async def search_docs_array(
    index: str, query_data: dict[str, Any], size: int, from_: int = 0, sort: Any | None = None
) -> Any:
    return await _get_db().search_docs_array(index, query_data, size, from_, sort)


async def update_doc(index: str, doc_id: str, data: dict[str, Any]) -> Any:
    return await _get_db().update_doc(index, doc_id, data)
