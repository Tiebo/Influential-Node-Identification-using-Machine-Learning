# Architecture Overview

## Backend

- Framework: FastAPI
- Storage: SQLite + Parquet/JSON
- Queue: FastAPI BackgroundTasks with single-runner lock
- Core services:
  - dataset generation (ER/BA/WS + IC/LT simulation)
  - experiment execution (degree/betweenness/closeness/eigenvector/kshell/xgboost/lightgbm/graphsage/gat)
  - metrics and spread benefit evaluation

## Frontend

- Framework: React + TypeScript + Vite
- UI: Ant Design
- Charts: ECharts
- Graph visualization: Cytoscape.js
- Data sync: React Query (3-second polling for running tasks)

## Data Flow

1. Create dataset via `POST /api/v1/datasets`.
2. Dataset graph/node artifacts stored in `storage/datasets/{dataset_id}`.
3. Create experiment via `POST /api/v1/experiments`.
4. Background worker executes queued experiment and writes `storage/experiments/{experiment_id}/results.json`.
5. Frontend polls status and loads metrics/ranking/graph endpoints after completion.
