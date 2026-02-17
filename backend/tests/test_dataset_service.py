from __future__ import annotations

import pandas as pd

from app.repositories.datasets import DatasetRepository
from app.schemas.dataset import CreateDatasetRequest, GraphType
from app.services.dataset_service import DatasetService


def test_dataset_labels_shape_and_range() -> None:
    service = DatasetService(DatasetRepository())
    payload = CreateDatasetRequest(
        graph_type=GraphType.ER,
        node_count=60,
        graph_count=1,
        seed=7,
        mc_runs=1,
    )
    summary = service.create_dataset(payload)
    detail = service.get_dataset(summary.dataset_id)

    assert detail is not None
    nodes_df = pd.read_parquet(detail.file_index["all_nodes_path"])
    assert len(nodes_df) == payload.node_count
    assert nodes_df["label_key_ic"].isin([0, 1]).all()
    assert nodes_df["label_key_lt"].isin([0, 1]).all()
    assert (nodes_df["influence_ic"] >= 1).all()
    assert (nodes_df["influence_lt"] >= 1).all()
