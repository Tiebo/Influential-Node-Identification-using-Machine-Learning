import axios, { AxiosError } from "axios";
import type {
  CreateDatasetRequest,
  CreateExperimentRequest,
  DatasetDetail,
  DatasetPreview,
  DatasetSummary,
  ExperimentDetail,
  ExperimentMetrics,
  ExperimentStatus,
  ExperimentSummary,
  DiffusionModel,
  GraphView,
  RankingResult,
} from "./types";

const api = axios.create({
  baseURL: "http://localhost:8000/api/v1",
  timeout: 30_000,
});

const RETRY_COUNT = 2;
const RETRY_DELAY = 1000;

const retryCondition = (error: AxiosError) => {
  if (!error.response) {
    return true;
  }
  const status = error.response.status;
  return status === 408 || status === 429 || status >= 500;
};

api.interceptors.response.use(
  (response) => response,
  async (error: AxiosError) => {
    const config = error.config;
    if (!config || !retryCondition(error)) {
      return Promise.reject(error);
    }

    let lastError = error;
    for (let attempt = 0; attempt < RETRY_COUNT; attempt++) {
      await new Promise((resolve) => setTimeout(resolve, RETRY_DELAY * (attempt + 1)));
      try {
        const response = await api(config);
        return response;
      } catch (e) {
        lastError = e as AxiosError;
      }
    }
    return Promise.reject(lastError);
  }
);

export async function createDataset(payload: CreateDatasetRequest): Promise<DatasetSummary> {
  // Dataset generation now computes IC + LT labels synchronously and may take longer than default timeout.
  const { data } = await api.post<DatasetSummary>("/datasets", payload, { timeout: 10 * 60 * 1000 });
  return data;
}

export async function getDataset(datasetId: string): Promise<DatasetDetail> {
  const { data } = await api.get<DatasetDetail>(`/datasets/${datasetId}`);
  return data;
}

export async function listDatasets(limit: number = 100): Promise<DatasetSummary[]> {
  const { data } = await api.get<{ items: DatasetSummary[] }>("/datasets", {
    params: { limit },
  });
  return data.items;
}

export async function deleteDataset(datasetId: string): Promise<{ ok: boolean; deleted_experiments: number }> {
  const { data } = await api.delete<{ ok: boolean; deleted_experiments: number }>(`/datasets/${datasetId}`);
  return data;
}

export async function getDatasetPreview(
  datasetId: string,
  graphId: number,
  maxNodes: number = 400,
): Promise<DatasetPreview> {
  const { data } = await api.get<DatasetPreview>(`/datasets/${datasetId}/preview`, {
    params: { graph_id: graphId, max_nodes: maxNodes },
  });
  return data;
}

export async function createExperiment(payload: CreateExperimentRequest): Promise<ExperimentSummary> {
  const { data } = await api.post<ExperimentSummary>("/experiments", payload);
  return data;
}

export async function listExperiments(limit: number = 100): Promise<ExperimentSummary[]> {
  const { data } = await api.get<{ items: ExperimentSummary[] }>("/experiments", {
    params: { limit },
  });
  return data.items;
}

export async function deleteExperiment(experimentId: string): Promise<{ ok: boolean }> {
  const { data } = await api.delete<{ ok: boolean }>(`/experiments/${experimentId}`);
  return data;
}

export async function getExperimentStatus(experimentId: string): Promise<ExperimentStatus> {
  const { data } = await api.get<ExperimentStatus>(`/experiments/${experimentId}/status`);
  return data;
}

export async function getExperimentDetail(experimentId: string): Promise<ExperimentDetail> {
  const { data } = await api.get<ExperimentDetail>(`/experiments/${experimentId}`);
  return data;
}

export async function getExperimentMetrics(experimentId: string): Promise<ExperimentMetrics> {
  const { data } = await api.get<ExperimentMetrics>(`/experiments/${experimentId}/metrics`);
  return data;
}

export async function getExperimentRanking(
  experimentId: string,
  model: string,
  k: number,
  diffusion: DiffusionModel,
): Promise<RankingResult> {
  const { data } = await api.get<RankingResult>(`/experiments/${experimentId}/ranking`, {
    params: { model, k, diffusion },
  });
  return data;
}

export async function getExperimentGraph(
  experimentId: string,
  model: string,
  diffusion: DiffusionModel,
): Promise<GraphView> {
  const { data } = await api.get<GraphView>(`/experiments/${experimentId}/graph`, {
    params: { model, diffusion },
  });
  return data;
}
