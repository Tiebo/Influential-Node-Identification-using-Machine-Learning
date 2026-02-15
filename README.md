# Social Influence Lab

FastAPI + React experiment platform for social network key-node identification.

## Project Structure

- `backend/`: FastAPI APIs, data generation, experiment execution.
- `frontend/`: React dashboard for dataset and experiment workflows.
- `storage/`: SQLite metadata and parquet/json artifacts.
- `docs/`: architecture docs.

## Quick Start

1. Start backend:

```bash
cd backend
python3 -m venv .venv
source .venv/bin/activate
pip install -r requirements.txt
uvicorn app.main:app --reload --port 8000
```

2. Start frontend in another terminal:

```bash
cd frontend
npm install
npm run dev
```

3. Open [http://localhost:5173](http://localhost:5173).
