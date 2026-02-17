from __future__ import annotations

from fastapi import APIRouter, HTTPException, Query

from app.api.deps import dataset_service, experiment_repo, experiment_service
from app.schemas.dataset import (
    CreateDatasetRequest,
    DatasetDetail,
    DatasetListResponse,
    DatasetPreview,
    DatasetSummary,
)

router = APIRouter(prefix="/datasets", tags=["datasets"])


@router.post("", response_model=DatasetSummary)
def create_dataset(payload: CreateDatasetRequest) -> DatasetSummary:
    return dataset_service.create_dataset(payload)


@router.get("/{dataset_id}", response_model=DatasetDetail)
def get_dataset(dataset_id: str) -> DatasetDetail:
    dataset = dataset_service.get_dataset(dataset_id)
    if not dataset:
        raise HTTPException(status_code=404, detail="dataset not found")
    try:
        dataset_service.ensure_dataset_files(dataset)
    except FileNotFoundError:
        raise HTTPException(status_code=409, detail="dataset files missing")
    return dataset


@router.get("/{dataset_id}/preview", response_model=DatasetPreview)
def get_dataset_preview(
    dataset_id: str,
    graph_id: int = Query(default=0, ge=0),
    max_nodes: int = Query(default=800, ge=50, le=3000),
) -> DatasetPreview:
    try:
        preview = dataset_service.get_dataset_preview(dataset_id=dataset_id, graph_id=graph_id, max_nodes=max_nodes)
    except FileNotFoundError:
        raise HTTPException(status_code=409, detail="dataset files missing")
    except ValueError:
        raise HTTPException(status_code=404, detail="graph not found")

    if not preview:
        raise HTTPException(status_code=404, detail="dataset not found")
    return preview


@router.get("", response_model=DatasetListResponse)
def list_datasets(limit: int = Query(default=20, ge=1, le=100)) -> DatasetListResponse:
    return DatasetListResponse(items=dataset_service.list_datasets(limit=limit))


@router.delete("/{dataset_id}")
def delete_dataset(dataset_id: str) -> dict[str, int | bool]:
    dataset = dataset_service.get_dataset(dataset_id)
    if not dataset:
        raise HTTPException(status_code=404, detail="dataset not found")

    related_experiments = experiment_repo.list_by_dataset(dataset_id)
    deleted_experiments = 0
    for row in related_experiments:
        if experiment_service.delete_experiment(row["id"]):
            deleted_experiments += 1

    deleted_dataset = dataset_service.delete_dataset(dataset_id)
    return {
        "ok": bool(deleted_dataset),
        "deleted_experiments": deleted_experiments,
    }
