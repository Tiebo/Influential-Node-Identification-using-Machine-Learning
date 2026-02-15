from __future__ import annotations

from pathlib import Path

PROJECT_ROOT = Path(__file__).resolve().parents[3]
BACKEND_ROOT = Path(__file__).resolve().parents[2]
STORAGE_ROOT = PROJECT_ROOT / "storage"
DATASETS_ROOT = STORAGE_ROOT / "datasets"
EXPERIMENTS_ROOT = STORAGE_ROOT / "experiments"
DB_PATH = STORAGE_ROOT / "app.db"

API_PREFIX = "/api/v1"
APP_NAME = "Social Influence Lab"
APP_VERSION = "0.1.0"


def ensure_directories() -> None:
    STORAGE_ROOT.mkdir(parents=True, exist_ok=True)
    DATASETS_ROOT.mkdir(parents=True, exist_ok=True)
    EXPERIMENTS_ROOT.mkdir(parents=True, exist_ok=True)
