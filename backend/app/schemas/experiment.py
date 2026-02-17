from __future__ import annotations

from datetime import datetime
from enum import Enum
from typing import Any

from pydantic import BaseModel, Field, model_validator
from app.schemas.dataset import DiffusionModel


class TaskType(str, Enum):
    classification = "classification"
    ranking = "ranking"


class ModelName(str, Enum):
    degree = "degree"
    betweenness = "betweenness"
    closeness = "closeness"
    eigenvector = "eigenvector"
    kshell = "kshell"
    xgboost = "xgboost"
    lightgbm = "lightgbm"
    graphsage = "graphsage"
    gat = "gat"


class CreateExperimentRequest(BaseModel):
    dataset_id: str = Field(min_length=3)
    task_type: TaskType = TaskType.ranking
    models: list[ModelName] = Field(
        default_factory=lambda: [
            ModelName.degree,
            ModelName.betweenness,
            ModelName.closeness,
            ModelName.eigenvector,
            ModelName.kshell,
            ModelName.xgboost,
            ModelName.lightgbm,
            ModelName.graphsage,
            ModelName.gat,
        ]
    )
    top_k: int = Field(default=20, ge=1, le=1000)
    train_ratio: float = Field(default=0.7, gt=0, lt=1)
    val_ratio: float = Field(default=0.1, ge=0, lt=1)
    seed: int = Field(default=42, ge=0, le=10_000_000)
    diffusions: list[DiffusionModel] = Field(default_factory=lambda: [DiffusionModel.IC, DiffusionModel.LT])

    @model_validator(mode="after")
    def validate_split(self) -> "CreateExperimentRequest":
        if self.train_ratio + self.val_ratio >= 0.95:
            raise ValueError("train_ratio + val_ratio must be < 0.95")
        if not self.models:
            raise ValueError("models cannot be empty")
        if not self.diffusions:
            raise ValueError("diffusions cannot be empty")
        return self


class ExperimentSummary(BaseModel):
    experiment_id: str
    dataset_id: str
    status: str
    created_at: datetime


class ExperimentStatus(BaseModel):
    experiment_id: str
    status: str
    progress: int
    current_step: str
    error_message: str | None = None


class ExperimentMetrics(BaseModel):
    experiment_id: str
    task_type: TaskType
    metrics: dict[str, dict[str, dict[str, float | None]]]
    spread: dict[str, dict[str, dict[str, float]]]


class RankingResult(BaseModel):
    experiment_id: str
    diffusion: DiffusionModel
    model: ModelName
    top_k: int
    items: list[dict[str, Any]]


class GraphView(BaseModel):
    experiment_id: str
    diffusion: DiffusionModel
    model: ModelName
    nodes: list[dict[str, Any]]
    edges: list[dict[str, Any]]
    node_score_map: dict[str, float]


class ExperimentListResponse(BaseModel):
    items: list[ExperimentSummary]


class ExperimentDetail(BaseModel):
    experiment_id: str
    dataset_id: str
    status: str
    created_at: datetime
    updated_at: datetime
    progress: int
    current_step: str
    error_message: str | None = None
    params: dict[str, Any]
