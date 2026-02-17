from __future__ import annotations

import json
import shutil
from datetime import datetime, timezone
from pathlib import Path
from uuid import uuid4

import networkx as nx
import numpy as np
import pandas as pd

from app.core.config import DATASETS_ROOT
from app.repositories.datasets import DatasetRepository
from app.schemas.dataset import CreateDatasetRequest, DatasetDetail, DatasetPreview, DatasetSummary, DiffusionModel
from app.services.diffusion import simulate_ic, simulate_lt
from app.services.graph_generator import generate_graph_with_attributes
from app.services.number_utils import r4, round_nested_floats

REQUIRED_PREVIEW_NODE_FIELDS = [
    "influence_ic",
    "influence_lt",
    "degree_centrality",
    "betweenness_centrality",
    "closeness_centrality",
    "eigenvector_centrality",
    "kshell",
    "label_key_ic",
    "label_key_lt",
]


class DatasetService:
    def __init__(self, repository: DatasetRepository) -> None:
        self.repository = repository

    def create_dataset(self, payload: CreateDatasetRequest) -> DatasetSummary:
        dataset_id = uuid4().hex[:12]
        created_at = datetime.now(timezone.utc)
        dataset_dir = DATASETS_ROOT / dataset_id
        dataset_dir.mkdir(parents=True, exist_ok=True)

        all_nodes: list[pd.DataFrame] = []
        all_edges: list[pd.DataFrame] = []
        graph_files: list[dict[str, str]] = []

        for graph_idx in range(payload.graph_count):
            rng = np.random.default_rng(payload.seed + graph_idx)
            generated = generate_graph_with_attributes(payload.graph_type, payload.node_count, rng)
            graph = generated.graph

            degree = nx.degree_centrality(graph)
            node_total = graph.number_of_nodes()
            if node_total > 1500:
                sample_k = min(300, max(50, int(node_total * 0.08)))
                betweenness = nx.betweenness_centrality(
                    graph,
                    k=sample_k,
                    normalized=True,
                    seed=int(payload.seed + graph_idx),
                )
            else:
                betweenness = nx.betweenness_centrality(graph, normalized=True)
            closeness = nx.closeness_centrality(graph)
            try:
                eigenvector = nx.eigenvector_centrality(graph, max_iter=1000, tol=1e-6)
            except Exception:
                eigenvector = {n: 0.0 for n in graph.nodes()}
            kshell = nx.core_number(graph)

            influence_ic = self._compute_influence(
                graph=graph,
                activity=generated.activity,
                trust=generated.trust,
                seed=payload.seed,
                graph_idx=graph_idx,
                node_count=payload.node_count,
                mc_runs=payload.mc_runs,
                diffusion=DiffusionModel.IC,
            )
            influence_lt = self._compute_influence(
                graph=graph,
                activity=generated.activity,
                trust=generated.trust,
                seed=payload.seed,
                graph_idx=graph_idx,
                node_count=payload.node_count,
                mc_runs=payload.mc_runs,
                diffusion=DiffusionModel.LT,
            )

            top_count = max(1, int(payload.node_count * 0.1))
            top_nodes_ic = set(np.argsort(-influence_ic)[:top_count].tolist())
            top_nodes_lt = set(np.argsort(-influence_lt)[:top_count].tolist())

            nodes_df = pd.DataFrame(
                {
                    "graph_id": graph_idx,
                    "node_id": np.arange(payload.node_count, dtype=int),
                    "activity": generated.activity,
                    "posting_rate": generated.posting_rate,
                    "trust": generated.trust,
                    "interest_0": generated.interest[:, 0],
                    "interest_1": generated.interest[:, 1],
                    "interest_2": generated.interest[:, 2],
                    "degree_centrality": [degree[n] for n in range(payload.node_count)],
                    "betweenness_centrality": [betweenness[n] for n in range(payload.node_count)],
                    "closeness_centrality": [closeness[n] for n in range(payload.node_count)],
                    "eigenvector_centrality": [eigenvector[n] for n in range(payload.node_count)],
                    "kshell": [float(kshell[n]) for n in range(payload.node_count)],
                    "influence_ic": influence_ic,
                    "influence_lt": influence_lt,
                    "label_key_ic": [1 if n in top_nodes_ic else 0 for n in range(payload.node_count)],
                    "label_key_lt": [1 if n in top_nodes_lt else 0 for n in range(payload.node_count)],
                }
            )

            edges_df = pd.DataFrame(list(graph.edges()), columns=["source", "target"])
            edges_df["graph_id"] = graph_idx

            nodes_path = dataset_dir / f"graph_{graph_idx}_nodes.parquet"
            edges_path = dataset_dir / f"graph_{graph_idx}_edges.parquet"
            nodes_df.to_parquet(nodes_path, index=False)
            edges_df.to_parquet(edges_path, index=False)

            all_nodes.append(nodes_df)
            all_edges.append(edges_df)
            graph_files.append(
                {
                    "graph_id": graph_idx,
                    "nodes_path": str(nodes_path),
                    "edges_path": str(edges_path),
                }
            )

        all_nodes_df = pd.concat(all_nodes, ignore_index=True)
        all_edges_df = pd.concat(all_edges, ignore_index=True)
        all_nodes_path = dataset_dir / "all_nodes.parquet"
        all_edges_path = dataset_dir / "all_edges.parquet"
        all_nodes_df.to_parquet(all_nodes_path, index=False)
        all_edges_df.to_parquet(all_edges_path, index=False)

        stats = {
            "graph_count": int(payload.graph_count),
            "node_count": int(payload.node_count),
            "total_nodes": int(all_nodes_df.shape[0]),
            "total_edges": int(all_edges_df.shape[0]),
            "avg_influence_ic": r4(float(all_nodes_df["influence_ic"].mean())),
            "avg_influence_lt": r4(float(all_nodes_df["influence_lt"].mean())),
            "positive_ratio_ic": r4(float(all_nodes_df["label_key_ic"].mean())),
            "positive_ratio_lt": r4(float(all_nodes_df["label_key_lt"].mean())),
        }
        file_index = {
            "dataset_dir": str(dataset_dir),
            "all_nodes_path": str(all_nodes_path),
            "all_edges_path": str(all_edges_path),
            "graphs": graph_files,
        }
        params = payload.model_dump()

        metadata_path = dataset_dir / "metadata.json"
        metadata_path.write_text(
            json.dumps({"dataset_id": dataset_id, "params": params, "stats": stats, "file_index": file_index}, indent=2),
            encoding="utf-8",
        )

        self.repository.create(
            dataset_id=dataset_id,
            status="ready",
            created_at=created_at.isoformat(),
            params=params,
            stats=stats,
            file_index=file_index,
            base_path=str(dataset_dir),
        )

        return DatasetSummary(
            dataset_id=dataset_id,
            status="ready",
            created_at=created_at,
            stats=stats,
        )

    def get_dataset(self, dataset_id: str) -> DatasetDetail | None:
        row = self.repository.get(dataset_id)
        if not row:
            return None
        stats = round_nested_floats(row["stats"])
        params = round_nested_floats(row["params"])
        file_index = round_nested_floats(row["file_index"])
        return DatasetDetail(
            dataset_id=row["id"],
            status=row["status"],
            created_at=datetime.fromisoformat(row["created_at"]),
            stats=stats,
            params=params,
            file_index=file_index,
        )

    def list_datasets(self, limit: int) -> list[DatasetSummary]:
        rows = self.repository.list_recent(limit)
        return [
            DatasetSummary(
                dataset_id=row["id"],
                status=row["status"],
                created_at=datetime.fromisoformat(row["created_at"]),
                stats=round_nested_floats(row["stats"]),
            )
            for row in rows
        ]

    def delete_dataset(self, dataset_id: str) -> bool:
        detail = self.get_dataset(dataset_id)
        if not detail:
            return False
        removed = self.repository.delete(dataset_id)
        dataset_dir = Path(str(detail.file_index.get("dataset_dir", "")))
        if dataset_dir.exists():
            shutil.rmtree(dataset_dir, ignore_errors=True)
        return removed

    def get_dataset_preview(self, dataset_id: str, graph_id: int, max_nodes: int = 800) -> DatasetPreview | None:
        detail = self.get_dataset(dataset_id)
        if not detail:
            return None
        self.ensure_dataset_files(detail)

        dataset_dir = Path(str(detail.file_index["dataset_dir"]))
        cache_dir = dataset_dir / "preview_cache"
        cache_dir.mkdir(parents=True, exist_ok=True)
        cache_path = cache_dir / f"graph_{graph_id}_max_{max_nodes}.json"
        if cache_path.exists():
            try:
                cached = json.loads(cache_path.read_text(encoding="utf-8"))
                if self._is_preview_cache_compatible(cached):
                    return DatasetPreview(**round_nested_floats(cached))
            except Exception:
                pass

        graph_file_entry = None
        for entry in detail.file_index.get("graphs", []):
            if int(entry.get("graph_id", -1)) == graph_id:
                graph_file_entry = entry
                break

        if graph_file_entry:
            nodes_df = pd.read_parquet(graph_file_entry["nodes_path"])
            edges_df = pd.read_parquet(graph_file_entry["edges_path"])
        else:
            nodes_df = pd.read_parquet(detail.file_index["all_nodes_path"])
            edges_df = pd.read_parquet(detail.file_index["all_edges_path"])
            nodes_df = nodes_df[nodes_df["graph_id"] == graph_id].copy()
            edges_df = edges_df[edges_df["graph_id"] == graph_id].copy()

        graph_nodes_df = nodes_df.copy()
        graph_edges_df = edges_df.copy()
        if graph_nodes_df.empty:
            raise ValueError("graph not found")

        self._ensure_centrality_columns(
            graph_nodes_df=graph_nodes_df,
            graph_edges_df=graph_edges_df,
            seed=int(detail.params.get("seed", 42)),
        )

        graph_nodes_df = graph_nodes_df.sort_values("node_id").reset_index(drop=True)
        if graph_nodes_df.shape[0] > max_nodes:
            influence_for_keep = np.maximum(
                graph_nodes_df["influence_ic"].to_numpy(dtype=float),
                graph_nodes_df["influence_lt"].to_numpy(dtype=float),
            )
            keep_nodes = set(
                graph_nodes_df.iloc[np.argsort(-influence_for_keep)[:max_nodes]]["node_id"].astype(int).tolist()
            )
            graph_nodes_df = graph_nodes_df[graph_nodes_df["node_id"].isin(keep_nodes)].copy()
            graph_edges_df = graph_edges_df[
                graph_edges_df["source"].isin(keep_nodes) & graph_edges_df["target"].isin(keep_nodes)
            ].copy()

        graph = nx.Graph()
        graph.add_nodes_from(graph_nodes_df["node_id"].astype(int).tolist())
        graph.add_edges_from(
            graph_edges_df[["source", "target"]].astype(int).itertuples(index=False, name=None)
        )
        positions = nx.spring_layout(graph, seed=42, iterations=30)
        if positions:
            xs = np.array([positions[int(n)][0] for n in graph_nodes_df["node_id"].astype(int).tolist()])
            ys = np.array([positions[int(n)][1] for n in graph_nodes_df["node_id"].astype(int).tolist()])
            x_min, x_max = float(xs.min()), float(xs.max())
            y_min, y_max = float(ys.min()), float(ys.max())
            x_range = max(x_max - x_min, 1e-6)
            y_range = max(y_max - y_min, 1e-6)
        else:
            x_min = y_min = 0.0
            x_range = y_range = 1.0

        nodes = [
            {
                "id": str(int(row.node_id)),
                "label": f"N{int(row.node_id)}",
                "influence_ic": r4(float(row.influence_ic)),
                "influence_lt": r4(float(row.influence_lt)),
                "degree_centrality": r4(float(row.degree_centrality)),
                "betweenness_centrality": r4(float(row.betweenness_centrality)),
                "closeness_centrality": r4(float(row.closeness_centrality)),
                "eigenvector_centrality": r4(float(row.eigenvector_centrality)),
                "kshell": r4(float(row.kshell)),
                "label_key_ic": int(row.label_key_ic),
                "label_key_lt": int(row.label_key_lt),
                "x": r4(float((positions[int(row.node_id)][0] - x_min) / x_range * 1200)),
                "y": r4(float((positions[int(row.node_id)][1] - y_min) / y_range * 1200)),
            }
            for row in graph_nodes_df.itertuples(index=False)
        ]
        edges = [
            {
                "id": f"{int(row.source)}-{int(row.target)}",
                "source": str(int(row.source)),
                "target": str(int(row.target)),
            }
            for row in graph_edges_df.itertuples(index=False)
        ]

        node_score_map_ic = {str(int(row.node_id)): r4(float(row.influence_ic)) for row in graph_nodes_df.itertuples(index=False)}
        node_score_map_lt = {str(int(row.node_id)): r4(float(row.influence_lt)) for row in graph_nodes_df.itertuples(index=False)}

        top_nodes_ic_df = graph_nodes_df.nlargest(20, "influence_ic")[["node_id", "influence_ic", "label_key_ic"]]
        top_nodes_lt_df = graph_nodes_df.nlargest(20, "influence_lt")[["node_id", "influence_lt", "label_key_lt"]]
        top_nodes_ic = [
            {
                "node_id": int(row.node_id),
                "influence": r4(float(row.influence_ic)),
                "label_key": int(row.label_key_ic),
            }
            for row in top_nodes_ic_df.itertuples(index=False)
        ]
        top_nodes_lt = [
            {
                "node_id": int(row.node_id),
                "influence": r4(float(row.influence_lt)),
                "label_key": int(row.label_key_lt),
            }
            for row in top_nodes_lt_df.itertuples(index=False)
        ]

        hist_counts_ic, hist_edges_ic = np.histogram(graph_nodes_df["influence_ic"].to_numpy(dtype=float), bins=10)
        hist_counts_lt, hist_edges_lt = np.histogram(graph_nodes_df["influence_lt"].to_numpy(dtype=float), bins=10)
        influence_histogram = {
            "IC": [
                {
                    "bin_start": r4(float(hist_edges_ic[i])),
                    "bin_end": r4(float(hist_edges_ic[i + 1])),
                    "count": r4(float(hist_counts_ic[i])),
                }
                for i in range(len(hist_counts_ic))
            ],
            "LT": [
                {
                    "bin_start": r4(float(hist_edges_lt[i])),
                    "bin_end": r4(float(hist_edges_lt[i + 1])),
                    "count": r4(float(hist_counts_lt[i])),
                }
                for i in range(len(hist_counts_lt))
            ],
        }

        summary = {
            "IC": {
                "avg_influence": r4(float(graph_nodes_df["influence_ic"].mean())),
                "std_influence": r4(float(graph_nodes_df["influence_ic"].std(ddof=0))),
                "positive_ratio": r4(float(graph_nodes_df["label_key_ic"].mean())),
                "avg_degree": r4(float(graph_nodes_df["degree_centrality"].mean())),
            },
            "LT": {
                "avg_influence": r4(float(graph_nodes_df["influence_lt"].mean())),
                "std_influence": r4(float(graph_nodes_df["influence_lt"].std(ddof=0))),
                "positive_ratio": r4(float(graph_nodes_df["label_key_lt"].mean())),
                "avg_degree": r4(float(graph_nodes_df["degree_centrality"].mean())),
            },
        }

        preview = DatasetPreview(
            dataset_id=dataset_id,
            graph_id=graph_id,
            node_count=int(graph_nodes_df.shape[0]),
            edge_count=int(graph_edges_df.shape[0]),
            nodes=nodes,
            edges=edges,
            node_score_map_ic=node_score_map_ic,
            node_score_map_lt=node_score_map_lt,
            top_nodes_ic=top_nodes_ic,
            top_nodes_lt=top_nodes_lt,
            summary=summary,
            influence_histogram=influence_histogram,
        )
        rounded_preview = round_nested_floats(preview.model_dump())
        cache_path.write_text(json.dumps(rounded_preview, ensure_ascii=False), encoding="utf-8")
        return DatasetPreview(**rounded_preview)

    @staticmethod
    def ensure_dataset_files(detail: DatasetDetail) -> None:
        needed = [
            detail.file_index["all_nodes_path"],
            detail.file_index["all_edges_path"],
        ]
        for path in needed:
            if not Path(path).exists():
                raise FileNotFoundError(path)

    @staticmethod
    def _is_preview_cache_compatible(cached: dict[str, object]) -> bool:
        nodes = cached.get("nodes")
        if not isinstance(nodes, list):
            return False
        if not nodes:
            return True
        first = nodes[0]
        if not isinstance(first, dict):
            return False
        if not all(field in first for field in REQUIRED_PREVIEW_NODE_FIELDS):
            return False

        edge_count = int(cached.get("edge_count", 0) or 0)
        if edge_count > 0:
            degree_vals = [float(n.get("degree_centrality", 0.0) or 0.0) for n in nodes if isinstance(n, dict)]
            closeness_vals = [float(n.get("closeness_centrality", 0.0) or 0.0) for n in nodes if isinstance(n, dict)]
            if degree_vals and closeness_vals:
                if max(abs(v) for v in degree_vals) == 0.0 and max(abs(v) for v in closeness_vals) == 0.0:
                    return False
        return True

    @staticmethod
    def _ensure_centrality_columns(graph_nodes_df: pd.DataFrame, graph_edges_df: pd.DataFrame, seed: int) -> None:
        required_columns = [
            "degree_centrality",
            "betweenness_centrality",
            "closeness_centrality",
            "eigenvector_centrality",
            "kshell",
        ]
        node_total = int(graph_nodes_df.shape[0])
        edge_total = int(graph_edges_df.shape[0])

        missing = [col for col in required_columns if col not in graph_nodes_df.columns]
        suspicious_zero = []
        if edge_total > 0:
            for col in ["degree_centrality", "closeness_centrality"]:
                if col in graph_nodes_df.columns:
                    col_vals = pd.to_numeric(graph_nodes_df[col], errors="coerce").fillna(0.0).to_numpy(dtype=float)
                    if col_vals.size > 0 and float(np.max(np.abs(col_vals))) == 0.0:
                        suspicious_zero.append(col)

        need_recompute = sorted(set(missing + suspicious_zero))
        if not need_recompute:
            return

        graph = nx.Graph()
        node_ids = graph_nodes_df["node_id"].astype(int).tolist()
        graph.add_nodes_from(node_ids)
        graph.add_edges_from(graph_edges_df[["source", "target"]].astype(int).itertuples(index=False, name=None))
        node_total = graph.number_of_nodes()

        centrality_maps: dict[str, dict[int, float]] = {}
        if "degree_centrality" in need_recompute:
            centrality_maps["degree_centrality"] = nx.degree_centrality(graph)
        if "betweenness_centrality" in need_recompute:
            if node_total > 1500:
                sample_k = min(300, max(50, int(node_total * 0.08)))
                centrality_maps["betweenness_centrality"] = nx.betweenness_centrality(
                    graph,
                    k=sample_k,
                    normalized=True,
                    seed=seed,
                )
            else:
                centrality_maps["betweenness_centrality"] = nx.betweenness_centrality(graph, normalized=True)
        if "closeness_centrality" in need_recompute:
            centrality_maps["closeness_centrality"] = nx.closeness_centrality(graph)
        if "eigenvector_centrality" in need_recompute:
            try:
                centrality_maps["eigenvector_centrality"] = nx.eigenvector_centrality(graph, max_iter=1000, tol=1e-6)
            except Exception:
                centrality_maps["eigenvector_centrality"] = {n: 0.0 for n in graph.nodes()}
        if "kshell" in need_recompute:
            centrality_maps["kshell"] = {n: float(v) for n, v in nx.core_number(graph).items()}

        for col in need_recompute:
            values = centrality_maps.get(col, {})
            graph_nodes_df[col] = [float(values.get(int(node_id), 0.0)) for node_id in node_ids]

    @staticmethod
    def _compute_influence(
        *,
        graph: nx.Graph,
        activity: np.ndarray,
        trust: np.ndarray,
        seed: int,
        graph_idx: int,
        node_count: int,
        mc_runs: int,
        diffusion: DiffusionModel,
    ) -> np.ndarray:
        influence = np.zeros(node_count, dtype=float)
        diffusion_seed_offset = 0 if diffusion == DiffusionModel.IC else 10_000_000
        for node_id in range(node_count):
            spread_total = 0.0
            for run_idx in range(mc_runs):
                run_rng = np.random.default_rng(
                    seed + diffusion_seed_offset + graph_idx * 100_000 + node_id * 97 + run_idx
                )
                if diffusion == DiffusionModel.IC:
                    spread_total += simulate_ic(
                        graph,
                        [node_id],
                        activity,
                        trust,
                        run_rng,
                    )
                else:
                    spread_total += simulate_lt(
                        graph,
                        [node_id],
                        activity,
                        run_rng,
                    )
            influence[node_id] = spread_total / mc_runs
        return influence
