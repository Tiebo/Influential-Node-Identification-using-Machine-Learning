from __future__ import annotations

import threading

from fastapi import BackgroundTasks

from app.repositories.experiments import ExperimentRepository
from app.services.experiment_service import ExperimentService


class ExperimentOrchestrator:
    def __init__(
        self,
        experiment_repo: ExperimentRepository,
        experiment_service: ExperimentService,
    ) -> None:
        self._repo = experiment_repo
        self._service = experiment_service
        self._lock = threading.Lock()

    def trigger(self, background_tasks: BackgroundTasks) -> None:
        background_tasks.add_task(self._run_pending)

    def _run_pending(self) -> None:
        if not self._lock.acquire(blocking=False):
            return

        try:
            while True:
                next_task = self._repo.pop_next_queued()
                if not next_task:
                    break

                experiment_id = next_task["id"]
                try:
                    self._service.run_experiment(experiment_id)
                except Exception as exc:
                    self._repo.update_status(
                        experiment_id,
                        status="failed",
                        progress=100,
                        current_step="failed",
                        error_message=str(exc),
                    )
        finally:
            self._lock.release()
