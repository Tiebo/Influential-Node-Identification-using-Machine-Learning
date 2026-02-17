from __future__ import annotations

import json
import shutil
from datetime import datetime, timezone
from pathlib import Path
from typing import Any

import networkx as nx
import numpy as np
import pandas as pd
from fastapi import HTTPException
from sklearn.model_selection import train_test_split
from xgboost import XGBClassifier, XGBRegressor

from app.core.config import EXPERIMENTS_ROOT
from app.repositories.datasets import DatasetRepository
from app.repositories.experiments import ExperimentRepository
from app.schemas.dataset import DiffusionModel
from app.schemas.experiment import CreateExperimentRequest, ModelName, TaskType
from app.services.diffusion import simulate_ic, simulate_lt
from app.services.graphsage import run_gnn_model
from app.services.metrics import classification_metrics, ranking_metrics, regression_metrics
from app.services.number_utils import r4, round_nested_floats


FEATURE_COLUMNS = [
    "activity",
    "posting_rate",
    "trust",
    "interest_0",
    "interest_1",
    "interest_2",
    "degree_centrality",
    "betweenness_centrality",
    "closeness_centrality",
    "eigenvector_centrality",
    "kshell",
]

DIFFUSION_TARGET_MAP = {
    DiffusionModel.IC: ("influence_ic", "label_key_ic"),
    DiffusionModel.LT: ("influence_lt", "label_key_lt"),
}


class ExperimentService:
    def __init__(
        self,
        experiment_repo: ExperimentRepository,
        dataset_repo: DatasetRepository,
    ) -> None:
        self.experiment_repo = experiment_repo
        self.dataset_repo = dataset_repo

    def create_experiment(self, payload: CreateExperimentRequest) -> tuple[str, datetime]:
        dataset = self.dataset_repo.get(payload.dataset_id)
        if not dataset:
            raise HTTPException(status_code=404, detail=f"dataset '{payload.dataset_id}' not found")

        experiment_id = datetime.now(timezone.utc).strftime("exp%Y%m%d%H%M%S%f")
        created_at = self.experiment_repo.create(
            experiment_id=experiment_id,
            dataset_id=payload.dataset_id,
            params=payload.model_dump(),
            status="queued",
        )
        return experiment_id, datetime.fromisoformat(created_at)

    def run_experiment(self, experiment_id: str) -> None:
        exp_row = self.experiment_repo.get(experiment_id)
        if not exp_row:
            raise ValueError(f"experiment '{experiment_id}' not found")

        dataset = self.dataset_repo.get(exp_row["dataset_id"])
        if not dataset:
            raise ValueError(f"dataset '{exp_row['dataset_id']}' not found")

        params = exp_row["params"]
        task_type = TaskType(params["task_type"])
        models = [ModelName(m) for m in params["models"]]
        diffusions = [DiffusionModel(d) for d in params.get("diffusions", [DiffusionModel.IC.value, DiffusionModel.LT.value])]
        top_k = int(params["top_k"])
        seed = int(params["seed"])
        train_ratio = float(params["train_ratio"])
        val_ratio = float(params["val_ratio"])

        nodes_path = Path(dataset["file_index"]["all_nodes_path"])
        edges_path = Path(dataset["file_index"]["all_edges_path"])
        if not nodes_path.exists() or not edges_path.exists():
            raise FileNotFoundError("dataset file missing")

        self.experiment_repo.update_status(
            experiment_id,
            status="running",
            progress=5,
            current_step="loading dataset",
            error_message=None,
        )

        nodes_df = pd.read_parquet(nodes_path)
        edges_df = pd.read_parquet(edges_path)
        nodes_df = self._ensure_feature_columns(nodes_df=nodes_df, edges_df=edges_df, seed=seed)
        self._ensure_diffusion_targets(nodes_df, diffusions)

        X = nodes_df[FEATURE_COLUMNS].to_numpy(dtype=float)
        idx = np.arange(len(nodes_df))
        test_size = max(0.05, 1.0 - train_ratio - val_ratio)
        train_idx, _ = train_test_split(
            idx,
            test_size=test_size,
            random_state=seed,
            stratify=None,
        )
        train_mask = np.zeros(len(nodes_df), dtype=bool)
        train_mask[train_idx] = True

        self.experiment_repo.update_status(
            experiment_id,
            status="running",
            progress=20,
            current_step="running baseline models",
        )

        result_by_diffusion: dict[str, dict[str, Any]] = {}
        total_diffusions = max(1, len(diffusions))

        for diffusion_index, diffusion in enumerate(diffusions):
            influence_col, label_col = DIFFUSION_TARGET_MAP[diffusion]
            y_class = nodes_df[label_col].to_numpy(dtype=int)
            y_rank = nodes_df[influence_col].to_numpy(dtype=float)

            if task_type == TaskType.classification:
                target = y_class.astype(float)
            else:
                target = y_rank

            scores_by_model = self._compute_scores_by_model(
                experiment_id=experiment_id,
                task_type=task_type,
                models=models,
                nodes_df=nodes_df,
                edges_df=edges_df,
                X=X,
                y_class=y_class,
                y_rank=y_rank,
                target=target,
                train_idx=train_idx,
                train_mask=train_mask,
                seed=seed + diffusion_index * 10_000,
            )

            metrics_by_model: dict[str, dict[str, float | None]] = {}
            spread_by_model: dict[str, dict[str, float]] = {}
            rankings_by_model: dict[str, list[dict[str, Any]]] = {}
            node_score_map: dict[str, dict[str, float]] = {}

            for model_name, scores in scores_by_model.items():
                model_metrics: dict[str, float | None] = {}
                if task_type == TaskType.classification:
                    model_metrics.update(classification_metrics(y_class, scores, top_k))
                else:
                    model_metrics.update(regression_metrics(y_rank, scores))
                model_metrics.update(ranking_metrics(y_rank, scores, top_k))
                metrics_by_model[model_name] = model_metrics

                per_graph_ranking = self._build_ranking(nodes_df, scores, top_k)
                rankings_by_model[model_name] = per_graph_ranking
                node_score_map[model_name] = {
                    f"{int(row.graph_id)}:{int(row.node_id)}": r4(float(scores[idx_pos]))
                    for idx_pos, row in enumerate(nodes_df.itertuples(index=False))
                }

                spread_by_model[model_name] = self._estimate_spread(
                    nodes_df=nodes_df,
                    edges_df=edges_df,
                    rankings=per_graph_ranking,
                    top_k=top_k,
                    diffusion=diffusion,
                    seed=seed + diffusion_index * 10_000,
                )

            result_by_diffusion[diffusion.value] = {
                "metrics": metrics_by_model,
                "spread": spread_by_model,
                "rankings": rankings_by_model,
                "node_scores": node_score_map,
            }

            progress = 25 + int(((diffusion_index + 1) / total_diffusions) * 65)
            self.experiment_repo.update_status(
                experiment_id,
                status="running",
                progress=min(progress, 90),
                current_step=f"evaluating metrics ({diffusion.value})",
            )

        result_dir = EXPERIMENTS_ROOT / experiment_id
        result_dir.mkdir(parents=True, exist_ok=True)
        result_path = result_dir / "results.json"

        result_payload = {
            "experiment_id": experiment_id,
            "dataset_id": dataset["id"],
            "task_type": task_type.value,
            "diffusions": result_by_diffusion,
            "generated_at": datetime.now(timezone.utc).isoformat(),
        }
        rounded_payload = round_nested_floats(result_payload)
        result_path.write_text(json.dumps(rounded_payload, indent=2, ensure_ascii=False), encoding="utf-8")

        self.experiment_repo.update_status(
            experiment_id,
            status="succeeded",
            progress=100,
            current_step="completed",
            error_message=exp_row.get("error_message"),
            result_path=str(result_path),
        )

    def get_status(self, experiment_id: str) -> dict[str, Any] | None:
        return self.experiment_repo.get(experiment_id)

    def get_result(self, experiment_id: str) -> dict[str, Any]:
        row = self.experiment_repo.get(experiment_id)
        if not row:
            raise HTTPException(status_code=404, detail="experiment not found")

        if row["status"] != "succeeded" or not row["result_path"]:
            raise HTTPException(status_code=409, detail="experiment result not ready")

        result_path = Path(row["result_path"])
        if not result_path.exists():
            raise HTTPException(status_code=409, detail="result file missing")

        raw = json.loads(result_path.read_text(encoding="utf-8"))
        return round_nested_floats(raw)

    def delete_experiment(self, experiment_id: str) -> bool:
        row = self.experiment_repo.get(experiment_id)
        if not row:
            return False
        result_path = row.get("result_path")
        if result_path:
            result_dir = Path(result_path).parent
            if result_dir.exists():
                shutil.rmtree(result_dir, ignore_errors=True)
        return self.experiment_repo.delete(experiment_id)

    def _compute_scores_by_model(
        self,
        *,
        experiment_id: str,
        task_type: TaskType,
        models: list[ModelName],
        nodes_df: pd.DataFrame,
        edges_df: pd.DataFrame,
        X: np.ndarray,
        y_class: np.ndarray,
        y_rank: np.ndarray,
        target: np.ndarray,
        train_idx: np.ndarray,
        train_mask: np.ndarray,
        seed: int,
    ) -> dict[str, np.ndarray]:
        scores_by_model: dict[str, np.ndarray] = {}

        for model in models:
            if model == ModelName.degree:
                scores_by_model[model.value] = nodes_df["degree_centrality"].to_numpy(dtype=float)
            elif model == ModelName.betweenness:
                scores_by_model[model.value] = nodes_df["betweenness_centrality"].to_numpy(dtype=float)
            elif model == ModelName.closeness:
                scores_by_model[model.value] = nodes_df["closeness_centrality"].to_numpy(dtype=float)
            elif model == ModelName.eigenvector:
                scores_by_model[model.value] = nodes_df["eigenvector_centrality"].to_numpy(dtype=float)
            elif model == ModelName.kshell:
                scores_by_model[model.value] = nodes_df["kshell"].to_numpy(dtype=float)

        if ModelName.xgboost in models:
            self.experiment_repo.update_status(
                experiment_id,
                status="running",
                current_step="training xgboost",
            )
            if task_type == TaskType.classification:
                xgb = XGBClassifier(
                    n_estimators=140,
                    max_depth=5,
                    learning_rate=0.08,
                    subsample=0.85,
                    colsample_bytree=0.85,
                    objective="binary:logistic",
                    random_state=seed,
                    n_jobs=4,
                )
                xgb.fit(X[train_idx], y_class[train_idx])
                xgb_scores = xgb.predict_proba(X)[:, 1]
            else:
                xgb = XGBRegressor(
                    n_estimators=180,
                    max_depth=6,
                    learning_rate=0.06,
                    subsample=0.9,
                    colsample_bytree=0.85,
                    random_state=seed,
                    n_jobs=4,
                )
                xgb.fit(X[train_idx], y_rank[train_idx])
                xgb_scores = xgb.predict(X)
            scores_by_model[ModelName.xgboost.value] = xgb_scores.astype(float)

        if ModelName.lightgbm in models:
            self.experiment_repo.update_status(
                experiment_id,
                status="running",
                current_step="training lightgbm",
            )
            try:
                from lightgbm import LGBMClassifier, LGBMRegressor

                if task_type == TaskType.classification:
                    lgbm = LGBMClassifier(
                        n_estimators=220,
                        learning_rate=0.05,
                        num_leaves=31,
                        subsample=0.9,
                        colsample_bytree=0.9,
                        verbose=-1,
                        random_state=seed,
                        n_jobs=4,
                    )
                    lgbm.fit(X[train_idx], y_class[train_idx])
                    lgbm_scores = lgbm.predict_proba(X)[:, 1]
                else:
                    lgbm = LGBMRegressor(
                        n_estimators=260,
                        learning_rate=0.05,
                        num_leaves=31,
                        subsample=0.9,
                        colsample_bytree=0.9,
                        verbose=-1,
                        random_state=seed,
                        n_jobs=4,
                    )
                    lgbm.fit(X[train_idx], y_rank[train_idx])
                    lgbm_scores = lgbm.predict(X)
                scores_by_model[ModelName.lightgbm.value] = lgbm_scores.astype(float)
            except Exception as exc:
                self.experiment_repo.update_status(
                    experiment_id,
                    status="running",
                    current_step="lightgbm unavailable, fallback to degree",
                    error_message=str(exc),
                )
                scores_by_model[ModelName.lightgbm.value] = nodes_df["degree_centrality"].to_numpy(dtype=float)

        if ModelName.graphsage in models:
            self.experiment_repo.update_status(
                experiment_id,
                status="running",
                current_step="training graphsage",
            )
            try:
                edge_index = self._build_edge_index(nodes_df, edges_df)
                gs_scores = run_gnn_model(
                    features=X,
                    edge_index=edge_index,
                    y_train=target,
                    train_mask=train_mask,
                    task_type=task_type.value,
                    seed=seed,
                    model_name="graphsage",
                )
                scores_by_model[ModelName.graphsage.value] = gs_scores.astype(float)
            except Exception as exc:
                self.experiment_repo.update_status(
                    experiment_id,
                    status="running",
                    current_step="graphsage unavailable, fallback to degree",
                    error_message=str(exc),
                )
                scores_by_model[ModelName.graphsage.value] = nodes_df["degree_centrality"].to_numpy(dtype=float)

        if ModelName.gat in models:
            self.experiment_repo.update_status(
                experiment_id,
                status="running",
                current_step="training gat",
            )
            try:
                edge_index = self._build_edge_index(nodes_df, edges_df)
                gat_scores = run_gnn_model(
                    features=X,
                    edge_index=edge_index,
                    y_train=target,
                    train_mask=train_mask,
                    task_type=task_type.value,
                    seed=seed,
                    model_name="gat",
                )
                scores_by_model[ModelName.gat.value] = gat_scores.astype(float)
            except Exception as exc:
                self.experiment_repo.update_status(
                    experiment_id,
                    status="running",
                    current_step="gat unavailable, fallback to degree",
                    error_message=str(exc),
                )
                scores_by_model[ModelName.gat.value] = nodes_df["degree_centrality"].to_numpy(dtype=float)

        return scores_by_model

    @staticmethod
    def _build_edge_index(nodes_df: pd.DataFrame, edges_df: pd.DataFrame) -> np.ndarray:
        node_table = nodes_df[["graph_id", "node_id"]].reset_index().rename(columns={"index": "idx"})
        mapped = edges_df.merge(node_table, left_on=["graph_id", "source"], right_on=["graph_id", "node_id"], how="left")
        mapped = mapped.rename(columns={"idx": "src_idx"}).drop(columns=["node_id"])
        mapped = mapped.merge(node_table, left_on=["graph_id", "target"], right_on=["graph_id", "node_id"], how="left")
        mapped = mapped.rename(columns={"idx": "dst_idx"}).drop(columns=["node_id"])

        src = mapped["src_idx"].to_numpy(dtype=int)
        dst = mapped["dst_idx"].to_numpy(dtype=int)
        undirected_src = np.concatenate([src, dst])
        undirected_dst = np.concatenate([dst, src])
        return np.vstack([undirected_src, undirected_dst])

    @staticmethod
    def _ensure_feature_columns(nodes_df: pd.DataFrame, edges_df: pd.DataFrame, seed: int) -> pd.DataFrame:
        needed = [
            "degree_centrality",
            "betweenness_centrality",
            "closeness_centrality",
            "eigenvector_centrality",
            "kshell",
        ]
        missing = [col for col in needed if col not in nodes_df.columns]
        if not missing:
            return nodes_df

        fixed = nodes_df.copy()
        if "graph_id" not in fixed.columns:
            fixed["graph_id"] = 0
        if "graph_id" not in edges_df.columns:
            edges_df = edges_df.copy()
            edges_df["graph_id"] = 0

        for graph_id, frame in fixed.groupby("graph_id"):
            idx = frame.index
            node_ids = frame["node_id"].astype(int).tolist()
            edge_frame = edges_df[edges_df["graph_id"] == graph_id]

            graph = nx.Graph()
            graph.add_nodes_from(node_ids)
            if not edge_frame.empty:
                graph.add_edges_from(edge_frame[["source", "target"]].astype(int).itertuples(index=False, name=None))

            node_total = graph.number_of_nodes()
            computed: dict[str, dict[int, float]] = {}

            if "degree_centrality" in missing:
                computed["degree_centrality"] = nx.degree_centrality(graph)
            if "betweenness_centrality" in missing:
                if node_total > 1500:
                    sample_k = min(300, max(50, int(node_total * 0.08)))
                    computed["betweenness_centrality"] = nx.betweenness_centrality(
                        graph,
                        k=sample_k,
                        normalized=True,
                        seed=seed + int(graph_id),
                    )
                else:
                    computed["betweenness_centrality"] = nx.betweenness_centrality(graph, normalized=True)
            if "closeness_centrality" in missing:
                computed["closeness_centrality"] = nx.closeness_centrality(graph)
            if "eigenvector_centrality" in missing:
                try:
                    computed["eigenvector_centrality"] = nx.eigenvector_centrality(graph, max_iter=1000, tol=1e-6)
                except Exception:
                    computed["eigenvector_centrality"] = {n: 0.0 for n in graph.nodes()}
            if "kshell" in missing:
                computed["kshell"] = {n: float(v) for n, v in nx.core_number(graph).items()}

            for col in missing:
                vals = computed.get(col, {})
                fixed.loc[idx, col] = [float(vals.get(node_id, 0.0)) for node_id in node_ids]

        return fixed

    @staticmethod
    def _ensure_diffusion_targets(nodes_df: pd.DataFrame, diffusions: list[DiffusionModel]) -> None:
        missing_cols: list[str] = []
        for diffusion in diffusions:
            influence_col, label_col = DIFFUSION_TARGET_MAP[diffusion]
            if influence_col not in nodes_df.columns:
                missing_cols.append(influence_col)
            if label_col not in nodes_df.columns:
                missing_cols.append(label_col)
        if missing_cols:
            raise ValueError(f"dataset missing diffusion target columns: {', '.join(sorted(set(missing_cols)))}")

    @staticmethod
    def _build_ranking(nodes_df: pd.DataFrame, scores: np.ndarray, top_k: int) -> list[dict[str, Any]]:
        ranking_df = nodes_df[["graph_id", "node_id"]].copy()
        ranking_df["score"] = scores
        ranking_df = ranking_df.sort_values(by=["score"], ascending=False).head(top_k)
        return [
            {
                "graph_id": int(row.graph_id),
                "node_id": int(row.node_id),
                "score": r4(float(row.score)),
            }
            for row in ranking_df.itertuples(index=False)
        ]

    @staticmethod
    def _estimate_spread(
        nodes_df: pd.DataFrame,
        edges_df: pd.DataFrame,
        rankings: list[dict[str, Any]],
        top_k: int,
        diffusion: DiffusionModel,
        seed: int,
    ) -> dict[str, float]:
        spread_vals: list[float] = []

        by_graph_nodes = {gid: frame for gid, frame in nodes_df.groupby("graph_id")}
        by_graph_edges = {gid: frame for gid, frame in edges_df.groupby("graph_id")}
        grouped_rankings: dict[int, list[int]] = {}
        for item in rankings:
            grouped_rankings.setdefault(int(item["graph_id"]), []).append(int(item["node_id"]))

        for graph_id, frame in by_graph_nodes.items():
            edges_frame = by_graph_edges.get(graph_id)
            if edges_frame is None or edges_frame.empty:
                continue

            graph = nx.Graph()
            graph.add_nodes_from(frame["node_id"].astype(int).tolist())
            graph.add_edges_from(
                edges_frame[["source", "target"]].astype(int).itertuples(index=False, name=None)
            )

            ordered = grouped_rankings.get(int(graph_id), [])
            seeds = ordered[:top_k] if ordered else frame.nlargest(top_k, "degree_centrality")["node_id"].astype(int).tolist()

            activity = frame.sort_values("node_id")["activity"].to_numpy(dtype=float)
            trust = frame.sort_values("node_id")["trust"].to_numpy(dtype=float)

            spread_graph = 0.0
            for run_idx in range(3):
                rng = np.random.default_rng(seed + int(graph_id) * 1000 + run_idx)
                if diffusion == DiffusionModel.IC:
                    spread_graph += simulate_ic(graph, seeds, activity, trust, rng)
                else:
                    spread_graph += simulate_lt(graph, seeds, activity, rng)
            spread_vals.append(spread_graph / 3.0)

        if not spread_vals:
            return {"avg_spread": 0.0, "coverage": 0.0}

        avg_spread = float(np.mean(spread_vals))
        avg_nodes_per_graph = float(nodes_df.groupby("graph_id").size().mean())
        coverage = 0.0 if avg_nodes_per_graph == 0 else float(avg_spread / avg_nodes_per_graph)
        return {"avg_spread": r4(avg_spread), "coverage": r4(coverage)}
