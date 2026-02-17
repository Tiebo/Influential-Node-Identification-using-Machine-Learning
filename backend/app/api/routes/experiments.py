from __future__ import annotations

from datetime import datetime

import pandas as pd
from fastapi import APIRouter, BackgroundTasks, HTTPException, Query

from app.api.deps import dataset_service, experiment_repo, experiment_service, orchestrator
from app.repositories.datasets import DatasetRepository
from app.schemas.dataset import DiffusionModel
from app.services.number_utils import r4
from app.schemas.experiment import (
    CreateExperimentRequest,
    ExperimentDetail,
    ExperimentListResponse,
    ExperimentMetrics,
    ExperimentStatus,
    ExperimentSummary,
    GraphView,
    ModelName,
    RankingResult,
)

router = APIRouter(prefix="/experiments", tags=["experiments"])
dataset_repo = DatasetRepository()


@router.post("", response_model=ExperimentSummary)
def create_experiment(payload: CreateExperimentRequest, background_tasks: BackgroundTasks) -> ExperimentSummary:
    experiment_id, created_at = experiment_service.create_experiment(payload)
    orchestrator.trigger(background_tasks)
    return ExperimentSummary(
        experiment_id=experiment_id,
        dataset_id=payload.dataset_id,
        status="queued",
        created_at=created_at,
    )


@router.get("/{experiment_id}/status", response_model=ExperimentStatus)
def get_experiment_status(experiment_id: str) -> ExperimentStatus:
    row = experiment_service.get_status(experiment_id)
    if not row:
        raise HTTPException(status_code=404, detail="experiment not found")

    return ExperimentStatus(
        experiment_id=experiment_id,
        status=row["status"],
        progress=row["progress"],
        current_step=row["current_step"],
        error_message=row["error_message"],
    )


@router.get("/{experiment_id}", response_model=ExperimentDetail)
def get_experiment_detail(experiment_id: str) -> ExperimentDetail:
    row = experiment_service.get_status(experiment_id)
    if not row:
        raise HTTPException(status_code=404, detail="experiment not found")
    return ExperimentDetail(
        experiment_id=row["id"],
        dataset_id=row["dataset_id"],
        status=row["status"],
        created_at=datetime.fromisoformat(row["created_at"]),
        updated_at=datetime.fromisoformat(row["updated_at"]),
        progress=row["progress"],
        current_step=row["current_step"],
        error_message=row["error_message"],
        params=row["params"],
    )


@router.get("/{experiment_id}/metrics", response_model=ExperimentMetrics)
def get_experiment_metrics(experiment_id: str) -> ExperimentMetrics:
    result = experiment_service.get_result(experiment_id)
    metrics_by_diffusion: dict[str, dict[str, dict[str, float | None]]] = {}
    spread_by_diffusion: dict[str, dict[str, dict[str, float]]] = {}
    for diffusion, payload in result.get("diffusions", {}).items():
        metrics_by_diffusion[diffusion] = payload.get("metrics", {})
        spread_by_diffusion[diffusion] = payload.get("spread", {})
    return ExperimentMetrics(
        experiment_id=experiment_id,
        task_type=result["task_type"],
        metrics=metrics_by_diffusion,
        spread=spread_by_diffusion,
    )


@router.get("/{experiment_id}/ranking", response_model=RankingResult)
def get_ranking(
    experiment_id: str,
    diffusion: DiffusionModel = Query(...),
    model: ModelName = Query(default=ModelName.degree),
    k: int = Query(default=20, ge=1, le=1000),
) -> RankingResult:
    result = experiment_service.get_result(experiment_id)
    diffusion_payload = result.get("diffusions", {}).get(diffusion.value)
    if diffusion_payload is None:
        raise HTTPException(status_code=404, detail=f"diffusion '{diffusion.value}' not in experiment")
    items = diffusion_payload.get("rankings", {}).get(model.value)
    if items is None:
        raise HTTPException(status_code=404, detail=f"model '{model.value}' not in experiment")
    return RankingResult(experiment_id=experiment_id, diffusion=diffusion, model=model, top_k=k, items=items[:k])


@router.get("/{experiment_id}/graph", response_model=GraphView)
def get_graph_view(
    experiment_id: str,
    diffusion: DiffusionModel = Query(...),
    model: ModelName = Query(default=ModelName.degree),
) -> GraphView:
    exp_row = experiment_repo.get(experiment_id)
    if not exp_row:
        raise HTTPException(status_code=404, detail="experiment not found")

    result = experiment_service.get_result(experiment_id)
    diffusion_payload = result.get("diffusions", {}).get(diffusion.value)
    if diffusion_payload is None:
        raise HTTPException(status_code=404, detail=f"diffusion '{diffusion.value}' not in experiment")
    score_map = diffusion_payload.get("node_scores", {}).get(model.value)
    if score_map is None:
        raise HTTPException(status_code=404, detail=f"model '{model.value}' not in experiment")

    dataset = dataset_repo.get(exp_row["dataset_id"])
    if not dataset:
        raise HTTPException(status_code=404, detail="dataset not found")

    detail = dataset_service.get_dataset(dataset["id"])
    if not detail:
        raise HTTPException(status_code=404, detail="dataset not found")

    nodes_df = pd.read_parquet(detail.file_index["all_nodes_path"])
    edges_df = pd.read_parquet(detail.file_index["all_edges_path"])

    graph_id = 0
    node_rows = nodes_df[nodes_df["graph_id"] == graph_id].copy()
    edge_rows = edges_df[edges_df["graph_id"] == graph_id].copy()

    node_score_view: dict[str, float] = {}
    for node_id in node_rows["node_id"].astype(int).tolist():
        key = f"{graph_id}:{node_id}"
        node_score_view[str(node_id)] = r4(float(score_map.get(key, 0.0)))

    nodes = [
        {
            "id": str(int(row.node_id)),
            "label": f"N{int(row.node_id)}",
            "graph_id": graph_id,
        }
        for row in node_rows.itertuples(index=False)
    ]
    edges = [
        {
            "id": f"{int(row.source)}-{int(row.target)}",
            "source": str(int(row.source)),
            "target": str(int(row.target)),
        }
        for row in edge_rows.itertuples(index=False)
    ]

    return GraphView(
        experiment_id=experiment_id,
        diffusion=diffusion,
        model=model,
        nodes=nodes,
        edges=edges,
        node_score_map=node_score_view,
    )


@router.get("", response_model=ExperimentListResponse)
def list_experiments(limit: int = Query(default=20, ge=1, le=100)) -> ExperimentListResponse:
    rows = experiment_repo.list_recent(limit=limit)
    items = [
        ExperimentSummary(
            experiment_id=row["id"],
            dataset_id=row["dataset_id"],
            status=row["status"],
            created_at=datetime.fromisoformat(row["created_at"]),
        )
        for row in rows
    ]
    return ExperimentListResponse(items=items)


@router.delete("/{experiment_id}")
def delete_experiment(experiment_id: str) -> dict[str, bool]:
    deleted = experiment_service.delete_experiment(experiment_id)
    if not deleted:
        raise HTTPException(status_code=404, detail="experiment not found")
    return {"ok": True}
