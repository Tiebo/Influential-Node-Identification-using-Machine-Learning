from __future__ import annotations

import math

import numpy as np
from scipy.stats import kendalltau, pearsonr, spearmanr
from sklearn.metrics import (
    f1_score,
    mean_absolute_error,
    mean_squared_error,
    ndcg_score,
    precision_score,
    r2_score,
    recall_score,
    roc_auc_score,
)

from app.services.number_utils import r4


def normalize_scores(scores: np.ndarray) -> np.ndarray:
    min_val = float(scores.min())
    max_val = float(scores.max())
    if math.isclose(min_val, max_val):
        return np.zeros_like(scores, dtype=float)
    return (scores - min_val) / (max_val - min_val)


def classification_metrics(y_true: np.ndarray, y_score: np.ndarray, top_k: int) -> dict[str, float | None]:
    y_true = y_true.astype(int)
    y_score = normalize_scores(y_score.astype(float))

    k = max(1, min(top_k, y_true.shape[0]))
    top_idx = np.argsort(-y_score)[:k]
    y_pred = np.zeros_like(y_true)
    y_pred[top_idx] = 1

    positives = int(y_true.sum())
    if positives == 0:
        recall_k = 0.0
    else:
        recall_k = float((y_true[top_idx] == 1).sum() / positives)

    metrics: dict[str, float | None] = {
        "f1": r4(float(f1_score(y_true, y_pred, zero_division=0))),
        "precision": r4(float(precision_score(y_true, y_pred, zero_division=0))),
        "recall": r4(float(recall_score(y_true, y_pred, zero_division=0))),
        "precision_at_k": r4(float(y_true[top_idx].sum() / k)),
        "recall_at_k": r4(recall_k),
    }

    if len(np.unique(y_true)) == 2:
        metrics["auc"] = r4(float(roc_auc_score(y_true, y_score)))
    else:
        metrics["auc"] = None

    return metrics


def ranking_metrics(y_true: np.ndarray, y_score: np.ndarray, top_k: int) -> dict[str, float | None]:
    y_true = y_true.astype(float)
    y_score = y_score.astype(float)
    k = max(1, min(top_k, y_true.shape[0]))

    ndcg = float(ndcg_score([y_true], [y_score], k=k))
    tau, _ = kendalltau(y_true, y_score)
    rho, _ = spearmanr(y_true, y_score)
    pr, _ = pearsonr(y_true, y_score)

    pred_top = np.argsort(-y_score)[:k]
    true_top = np.argsort(-y_true)[:k]
    pred_set = set(pred_top.tolist())
    true_set = set(true_top.tolist())
    union = pred_set | true_set
    jaccard_at_k = float(len(pred_set & true_set) / len(union)) if union else 0.0

    rbo_k = _rbo_at_k(pred_ranking=np.argsort(-y_score), true_ranking=np.argsort(-y_true), k=k, p=0.9)

    return {
        "ndcg_at_k": r4(ndcg),
        "kendall_tau": None if np.isnan(tau) else r4(float(tau)),
        "spearman": None if np.isnan(rho) else r4(float(rho)),
        "pearson": None if np.isnan(pr) else r4(float(pr)),
        "jaccard_at_k": r4(jaccard_at_k),
        "rbo_at_k": r4(rbo_k),
    }


def regression_metrics(y_true: np.ndarray, y_pred: np.ndarray) -> dict[str, float | None]:
    mae = float(mean_absolute_error(y_true, y_pred))
    rmse = float(np.sqrt(mean_squared_error(y_true, y_pred)))
    r2 = float(r2_score(y_true, y_pred))
    return {
        "mae": r4(mae),
        "rmse": r4(rmse),
        "r2": r4(r2),
    }


def _rbo_at_k(pred_ranking: np.ndarray, true_ranking: np.ndarray, k: int, p: float = 0.9) -> float:
    k = max(1, min(k, len(pred_ranking), len(true_ranking)))
    if not (0 < p < 1):
        p = 0.9

    pred_seen: set[int] = set()
    true_seen: set[int] = set()
    summation = 0.0
    for d in range(1, k + 1):
        pred_seen.add(int(pred_ranking[d - 1]))
        true_seen.add(int(true_ranking[d - 1]))
        overlap = len(pred_seen & true_seen)
        agreement = overlap / d
        summation += agreement * (p ** (d - 1))
    return float((1 - p) * summation)
