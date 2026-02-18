# Social Influence Lab

FastAPI + React experiment platform for social network key-node identification.

## Project Structure

- `backend/`: FastAPI APIs, data generation, GraphSAGE experiment execution.
- `frontend/`: React dashboard for dataset and experiment workflows.
- `storage/`: SQLite metadata and parquet/json artifacts.
- `docs/`: Architecture documentation.
- `start.sh`: One-click startup script for both services.

## Quick Start

### Option 1: One-click startup (Recommended)

```bash
./start.sh --install  # First time: auto-install dependencies
```

### Option 2: Manual startup

1. Start backend:

```bash
cd backend
python3 -m venv .venv
source .venv/bin/activate
pip install -r requirements.txt
uvicorn app.main:app --host 0.0.0.0 --port 8000 --reload
```

2. Start frontend in another terminal:

```bash
cd frontend
npm install
npm run dev
```

3. Open [http://localhost:5173](http://localhost:5173).

## Features

- **Dataset Management**: Generate and import graph data (nodes, edges)
- **GraphSAGE Experiments**: Run key node identification algorithms
- **Visualization**: Network graph display, metrics charts
- **Storage**: SQLite + Parquet file format
