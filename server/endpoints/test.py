from fastapi import APIRouter

router = APIRouter(tags=["Health & Diagnostics"])


@router.get("/test")
def test_connection() -> dict:
    return {
        "status": "ok",
        "message": "Backend is reachable",
    }
