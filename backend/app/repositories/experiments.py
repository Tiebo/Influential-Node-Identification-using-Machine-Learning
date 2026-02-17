from __future__ import annotations

import json
from datetime import datetime, timezone
from typing import Any

from app.core.db import get_conn


class ExperimentRepository:
    def create(
        self,
        experiment_id: str,
        dataset_id: str,
        params: dict[str, Any],
        status: str = "queued",
    ) -> str:
        now = datetime.now(timezone.utc).isoformat()
        with get_conn() as conn:
            conn.execute(
                """
                INSERT INTO experiments (
                    id, dataset_id, status, progress, current_step, error_message,
                    created_at, updated_at, params_json, result_path
                ) VALUES (?, ?, ?, ?, ?, ?, ?, ?, ?, ?)
                """,
                (
                    experiment_id,
                    dataset_id,
                    status,
                    0,
                    "queued",
                    None,
                    now,
                    now,
                    json.dumps(params),
                    None,
                ),
            )
        return now

    def get(self, experiment_id: str) -> dict[str, Any] | None:
        with get_conn() as conn:
            row = conn.execute("SELECT * FROM experiments WHERE id = ?", (experiment_id,)).fetchone()
        if not row:
            return None
        return self._to_dict(row)

    def list_recent(self, limit: int = 20) -> list[dict[str, Any]]:
        with get_conn() as conn:
            rows = conn.execute(
                "SELECT * FROM experiments ORDER BY created_at DESC LIMIT ?",
                (limit,),
            ).fetchall()
        return [self._to_dict(row) for row in rows]

    def list_by_dataset(self, dataset_id: str) -> list[dict[str, Any]]:
        with get_conn() as conn:
            rows = conn.execute(
                "SELECT * FROM experiments WHERE dataset_id = ? ORDER BY created_at DESC",
                (dataset_id,),
            ).fetchall()
        return [self._to_dict(row) for row in rows]

    def delete(self, experiment_id: str) -> bool:
        with get_conn() as conn:
            cur = conn.execute("DELETE FROM experiments WHERE id = ?", (experiment_id,))
            return cur.rowcount > 0

    def delete_by_dataset(self, dataset_id: str) -> int:
        with get_conn() as conn:
            cur = conn.execute("DELETE FROM experiments WHERE dataset_id = ?", (dataset_id,))
            return int(cur.rowcount)

    def pop_next_queued(self) -> dict[str, Any] | None:
        with get_conn() as conn:
            row = conn.execute(
                "SELECT * FROM experiments WHERE status = 'queued' ORDER BY created_at ASC LIMIT 1"
            ).fetchone()
        if not row:
            return None
        return self._to_dict(row)

    def update_status(
        self,
        experiment_id: str,
        *,
        status: str,
        progress: int | None = None,
        current_step: str | None = None,
        error_message: str | None = None,
        result_path: str | None = None,
    ) -> None:
        current = self.get(experiment_id)
        if not current:
            return

        next_progress = current["progress"] if progress is None else progress
        next_step = current["current_step"] if current_step is None else current_step
        next_error = current["error_message"] if error_message is None else error_message
        next_result_path = current["result_path"] if result_path is None else result_path
        now = datetime.now(timezone.utc).isoformat()

        with get_conn() as conn:
            conn.execute(
                """
                UPDATE experiments
                SET status = ?, progress = ?, current_step = ?, error_message = ?, result_path = ?, updated_at = ?
                WHERE id = ?
                """,
                (
                    status,
                    next_progress,
                    next_step,
                    next_error,
                    next_result_path,
                    now,
                    experiment_id,
                ),
            )

    def mark_incomplete_failed(self) -> None:
        now = datetime.now(timezone.utc).isoformat()
        with get_conn() as conn:
            conn.execute(
                """
                UPDATE experiments
                SET status = 'failed', current_step = 'interrupted',
                    error_message = 'Process restarted before task completion', updated_at = ?
                WHERE status IN ('queued', 'running')
                """,
                (now,),
            )

    @staticmethod
    def _to_dict(row: Any) -> dict[str, Any]:
        return {
            "id": row["id"],
            "dataset_id": row["dataset_id"],
            "status": row["status"],
            "progress": row["progress"],
            "current_step": row["current_step"],
            "error_message": row["error_message"],
            "created_at": row["created_at"],
            "updated_at": row["updated_at"],
            "params": json.loads(row["params_json"]),
            "result_path": row["result_path"],
        }
