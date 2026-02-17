from __future__ import annotations

from datetime import datetime
from enum import Enum
from typing import Any

from pydantic import BaseModel, Field


class GraphType(str, Enum):
    ER = "ER"
    BA = "BA"
    WS = "WS"


class DiffusionModel(str, Enum):
    IC = "IC"
    LT = "LT"


class CreateDatasetRequest(BaseModel):
    graph_type: GraphType
    node_count: int = Field(ge=50, le=20000)
    graph_count: int = Field(default=1, ge=1, le=1)
    seed: int = Field(default=42, ge=0, le=10_000_000)
    mc_runs: int = Field(default=8, ge=1, le=100)


class DatasetSummary(BaseModel):
    dataset_id: str
    status: str
    created_at: datetime
    stats: dict[str, Any]


class DatasetDetail(DatasetSummary):
    params: dict[str, Any]
    file_index: dict[str, Any]


class DatasetListResponse(BaseModel):
    items: list[DatasetSummary]


class DatasetPreview(BaseModel):
    dataset_id: str
    graph_id: int
    node_count: int
    edge_count: int
    nodes: list[dict[str, Any]]
    edges: list[dict[str, Any]]
    node_score_map_ic: dict[str, float]
    node_score_map_lt: dict[str, float]
    top_nodes_ic: list[dict[str, Any]]
    top_nodes_lt: list[dict[str, Any]]
    summary: dict[str, dict[str, float]]
    influence_histogram: dict[str, list[dict[str, float]]]
