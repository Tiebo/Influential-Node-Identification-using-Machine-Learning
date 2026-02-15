# Backend (FastAPI)

## Setup

```bash
cd backend
python3 -m venv .venv
source .venv/bin/activate
pip install -r requirements.txt
```

## Run

```bash
uvicorn app.main:app --reload --port 8000
```

## Tests

```bash
pytest
```

## Export OpenAPI

```bash
python scripts/export_openapi.py
```
