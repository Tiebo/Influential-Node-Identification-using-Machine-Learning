from __future__ import annotations

import json
from typing import Any

from app.core.db import get_conn


class DatasetRepository:
    def create(
        self,
        dataset_id: str,
        status: str,
        created_at: str,
        params: dict[str, Any],
        stats: dict[str, Any],
        file_index: dict[str, Any],
        base_path: str,
    ) -> None:
        with get_conn() as conn:
            conn.execute(
                """
                INSERT INTO datasets (id, status, created_at, params_json, stats_json, file_index_json, base_path)
                VALUES (?, ?, ?, ?, ?, ?, ?)
                """,
                (
                    dataset_id,
                    status,
                    created_at,
                    json.dumps(params),
                    json.dumps(stats),
                    json.dumps(file_index),
                    base_path,
                ),
            )

    def get(self, dataset_id: str) -> dict[str, Any] | None:
        with get_conn() as conn:
            row = conn.execute("SELECT * FROM datasets WHERE id = ?", (dataset_id,)).fetchone()
        if not row:
            return None
        return self._to_dict(row)

    def list_recent(self, limit: int = 20) -> list[dict[str, Any]]:
        with get_conn() as conn:
            rows = conn.execute(
                "SELECT * FROM datasets ORDER BY created_at DESC LIMIT ?",
                (limit,),
            ).fetchall()
        return [self._to_dict(row) for row in rows]

    def delete(self, dataset_id: str) -> bool:
        with get_conn() as conn:
            cur = conn.execute("DELETE FROM datasets WHERE id = ?", (dataset_id,))
            return cur.rowcount > 0

    @staticmethod
    def _to_dict(row: Any) -> dict[str, Any]:
        return {
            "id": row["id"],
            "status": row["status"],
            "created_at": row["created_at"],
            "params": json.loads(row["params_json"]),
            "stats": json.loads(row["stats_json"]),
            "file_index": json.loads(row["file_index_json"]),
            "base_path": row["base_path"],
        }
