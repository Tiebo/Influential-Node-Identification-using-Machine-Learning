from __future__ import annotations

from app.repositories.datasets import DatasetRepository
from app.repositories.experiments import ExperimentRepository
from app.services.dataset_service import DatasetService
from app.services.experiment_service import ExperimentService
from app.tasks.orchestrator import ExperimentOrchestrator


dataset_repo = DatasetRepository()
experiment_repo = ExperimentRepository()

dataset_service = DatasetService(dataset_repo)
experiment_service = ExperimentService(experiment_repo=experiment_repo, dataset_repo=dataset_repo)
orchestrator = ExperimentOrchestrator(experiment_repo=experiment_repo, experiment_service=experiment_service)
