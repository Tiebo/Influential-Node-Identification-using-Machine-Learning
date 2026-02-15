from __future__ import annotations

from fastapi import APIRouter

from app.core.config import APP_NAME, APP_VERSION

router = APIRouter(tags=["health"])


@router.get("/health")
def health_check() -> dict[str, object]:
    dependency_status = {
        "xgboost": _is_available("xgboost"),
        "lightgbm": _is_available("lightgbm"),
        "torch": _is_available("torch"),
        "torch_geometric": _is_available("torch_geometric"),
    }
    return {
        "name": APP_NAME,
        "version": APP_VERSION,
        "status": "ok",
        "dependencies": dependency_status,
    }


def _is_available(module_name: str) -> bool:
    try:
        __import__(module_name)
        return True
    except Exception:
        return False
