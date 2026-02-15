from __future__ import annotations

import time

from fastapi.testclient import TestClient
from app.main import app


def test_api_end_to_end_flow() -> None:
    with TestClient(app) as client:
        ds_resp = client.post(
            "/api/v1/datasets",
            json={
                "graph_type": "ER",
                "node_count": 70,
                "graph_count": 1,
                "seed": 11,
                "diffusion_model": "IC",
                "mc_runs": 1,
            },
        )
        assert ds_resp.status_code == 200
        dataset_id = ds_resp.json()["dataset_id"]

        exp_resp = client.post(
            "/api/v1/experiments",
            json={
                "dataset_id": dataset_id,
                "task_type": "classification",
                "models": ["degree"],
                "top_k": 10,
                "train_ratio": 0.7,
                "val_ratio": 0.1,
                "seed": 11,
            },
        )
        assert exp_resp.status_code == 200
        experiment_id = exp_resp.json()["experiment_id"]

        status_payload = None
        for _ in range(80):
            status_resp = client.get(f"/api/v1/experiments/{experiment_id}/status")
            assert status_resp.status_code == 200
            status_payload = status_resp.json()
            if status_payload["status"] in {"succeeded", "failed"}:
                break
            time.sleep(0.1)

        assert status_payload is not None
        assert status_payload["status"] == "succeeded"

        metrics_resp = client.get(f"/api/v1/experiments/{experiment_id}/metrics")
        assert metrics_resp.status_code == 200
        metrics = metrics_resp.json()
        assert "degree" in metrics["metrics"]

        preview_resp = client.get(f"/api/v1/datasets/{dataset_id}/preview")
        assert preview_resp.status_code == 200
        preview = preview_resp.json()
        assert preview["node_count"] > 0
        assert preview["edge_count"] >= 0
