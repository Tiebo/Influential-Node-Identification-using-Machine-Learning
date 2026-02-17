import { useMemo, useState } from "react";
import { useMutation, useQuery } from "@tanstack/react-query";
import {
  Alert,
  Button,
  Card,
  Col,
  message,
  Modal,
  Progress,
  Row,
  Select,
  Space,
  Spin,
  Table,
  Tabs,
  Typography,
} from "antd";
import { useNavigate, useParams } from "react-router-dom";
import {
  createExperiment,
  getDataset,
  getDatasetPreview,
  getExperimentDetail,
  getExperimentGraph,
  getExperimentMetrics,
  getExperimentRanking,
  listExperiments,
} from "../api/client";
import MetricsBarChart from "../components/charts/MetricsBarChart";
import SpreadLineChart from "../components/charts/SpreadLineChart";
import TopKChart from "../components/charts/TopKChart";
import NetworkGraph from "../components/NetworkGraph";
import { useExperimentPolling } from "../hooks/useExperimentPolling";
import type { DiffusionModel } from "../api/types";

const modelOptions = [
  "degree",
  "betweenness",
  "closeness",
  "eigenvector",
  "kshell",
  "xgboost",
  "lightgbm",
  "graphsage",
  "gat",
];
const modelLabelMap: Record<string, string> = {
  degree: "度中心性（degree）",
  betweenness: "介数中心性（betweenness）",
  closeness: "接近中心性（closeness）",
  eigenvector: "特征向量中心性（eigenvector）",
  kshell: "K-shell（kshell）",
  xgboost: "XGBoost（xgboost）",
  lightgbm: "LightGBM（lightgbm）",
  graphsage: "GraphSAGE（graphsage）",
  gat: "GAT（gat）",
};

function ExperimentDetailPage() {
  const { id = "" } = useParams();
  const navigate = useNavigate();
  const [messageApi, contextHolder] = message.useMessage();
  const [model, setModel] = useState<string>("degree");
  const [k, setK] = useState<number>(20);
  const [graphModalOpen, setGraphModalOpen] = useState<boolean>(false);
  const [historyModalOpen, setHistoryModalOpen] = useState<boolean>(false);
  const [diffusion, setDiffusion] = useState<DiffusionModel>("IC");
  const [exporting, setExporting] = useState<boolean>(false);

  const statusQuery = useExperimentPolling(id);
  const ready = statusQuery.data?.status === "succeeded";

  const metricsQuery = useQuery({
    queryKey: ["exp-metrics", id],
    queryFn: () => getExperimentMetrics(id),
    enabled: ready,
  });

  const rankingQuery = useQuery({
    queryKey: ["exp-ranking", id, diffusion, model, k],
    queryFn: () => getExperimentRanking(id, model, k, diffusion),
    enabled: ready,
  });

  const graphQuery = useQuery({
    queryKey: ["exp-graph", id, diffusion, model],
    queryFn: () => getExperimentGraph(id, model, diffusion),
    enabled: ready && graphModalOpen,
  });

  const detailQuery = useQuery({
    queryKey: ["exp-detail", id],
    queryFn: () => getExperimentDetail(id),
    enabled: Boolean(id),
  });

  const historyQuery = useQuery({
    queryKey: ["exp-history", id],
    queryFn: () => listExperiments(100),
    enabled: Boolean(id),
  });

  const rerunMutation = useMutation({
    mutationFn: createExperiment,
    onSuccess: (data) => {
      messageApi.success(`已创建运行实验：${data.experiment_id}`);
      navigate(`/experiments/${data.experiment_id}`);
    },
    onError: () => {
      messageApi.error("运行创建失败");
    },
  });

  const status = statusQuery.data;

  const statusClass = useMemo(() => {
    if (!status) return "";
    if (status.status === "failed") return "status-failed";
    if (status.status === "succeeded") return "status-succeeded";
    return "status-running";
  }, [status]);
  const statusLabelMap: Record<string, string> = {
    queued: "排队中",
    running: "运行中",
    succeeded: "已完成",
    failed: "失败",
  };
  const stepLabelMap: Record<string, string> = {
    queued: "排队中",
    completed: "已完成",
    failed: "执行失败",
    interrupted: "中断",
    "loading dataset": "加载数据集",
    "running baseline models": "运行基线模型",
    "training xgboost": "训练 XGBoost",
    "training lightgbm": "训练 LightGBM",
    "training graphsage": "训练 GraphSAGE",
    "training gat": "训练 GAT",
    "lightgbm unavailable, fallback to degree": "LightGBM 不可用，回退至度中心性",
    "graphsage unavailable, fallback to degree": "GraphSAGE 不可用，回退至度中心性",
    "gat unavailable, fallback to degree": "GAT 不可用，回退至度中心性",
    "evaluating metrics": "评估指标",
  };

  const historyItems = useMemo(() => {
    const datasetId = detailQuery.data?.dataset_id;
    if (!datasetId || !historyQuery.data) return [];
    return historyQuery.data
      .filter((x) => x.dataset_id === datasetId)
      .map((x) => ({
        experiment_id: x.experiment_id,
        created_at: x.created_at,
        status: x.status,
      }));
  }, [detailQuery.data?.dataset_id, historyQuery.data]);

  const handleRerun = () => {
    const params = detailQuery.data?.params;
    if (!params) {
      messageApi.error("未获取到实验参数，无法运行");
      return;
    }
    rerunMutation.mutate(params);
  };

  const handleExportJson = async () => {
    if (exporting) return;
    try {
      setExporting(true);
      const datasetId = detailQuery.data?.dataset_id;
      let datasetDetail = null;
      let datasetPreview = null;
      let graphViews: Record<DiffusionModel, unknown> | null = null;

      if (datasetId) {
        const [detail, preview] = await Promise.all([
          getDataset(datasetId),
          getDatasetPreview(datasetId, 0, 1200),
        ]);
        datasetDetail = detail;
        datasetPreview = preview;
      }

      if (statusQuery.data?.status === "succeeded") {
        const [graphIc, graphLt] = await Promise.all([
          getExperimentGraph(id, model, "IC"),
          getExperimentGraph(id, model, "LT"),
        ]);
        graphViews = { IC: graphIc, LT: graphLt };
      }

      const payload = {
        exported_at: new Date().toISOString(),
        experiment_id: id,
        selected_model: model,
        selected_diffusion: diffusion,
        selected_top_k: k,
        status: statusQuery.data ?? null,
        detail: detailQuery.data ?? null,
        metrics: metricsQuery.data ?? null,
        ranking: rankingQuery.data ?? null,
        history: historyItems,
        network: {
          dataset_detail: datasetDetail,
          dataset_preview_graph_0: datasetPreview,
          graph_views_by_diffusion_for_selected_model: graphViews,
        },
      };
      const jsonText = JSON.stringify(payload, null, 2);
      const blob = new Blob([jsonText], { type: "application/json;charset=utf-8" });
      const url = window.URL.createObjectURL(blob);
      const link = document.createElement("a");
      link.href = url;
      link.download = `experiment_${id}.json`;
      document.body.appendChild(link);
      link.click();
      link.remove();
      window.URL.revokeObjectURL(url);
      messageApi.success("已导出 JSON");
    } catch (error) {
      const msg = error instanceof Error ? error.message : "未知错误";
      messageApi.error(`导出失败：${msg}`);
    } finally {
      setExporting(false);
    }
  };

  return (
    <div>
      {contextHolder}
      <Typography.Title level={3}>实验详情</Typography.Title>
      <Card className="page-card" style={{ marginBottom: 16 }}>
        {statusQuery.isLoading ? (
          <Spin />
        ) : (
          <Space direction="vertical" style={{ width: "100%" }}>
            <Typography.Text strong>实验 ID：{id}</Typography.Text>
            <Typography.Text className={statusClass}>
              状态：{statusLabelMap[status?.status ?? ""] ?? "未知"} -{" "}
              {stepLabelMap[status?.current_step ?? ""] ?? status?.current_step ?? "-"}
            </Typography.Text>
            <Progress percent={status?.progress ?? 0} />
            {status?.status === "failed" && (
              <Alert
                type="error"
                message="任务失败"
                description={status.error_message ?? "未知错误"}
                showIcon
              />
            )}
          </Space>
        )}
      </Card>

      {ready && metricsQuery.data && (
        <>
          <Card className="page-card" style={{ marginBottom: 16 }}>
            <Space>
              <Typography.Text strong>网络视图（图 0）</Typography.Text>
              <Button type="primary" onClick={() => setGraphModalOpen(true)}>
                打开网络视图
              </Button>
              <Button onClick={() => setHistoryModalOpen(true)}>历史实验记录（{historyItems.length}）</Button>
              <Button onClick={handleRerun} loading={rerunMutation.isPending}>
                重新运行
              </Button>
              <Button onClick={handleExportJson} loading={exporting}>
                导出 JSON
              </Button>
            </Space>
          </Card>

          <Card className="page-card" style={{ marginBottom: 16 }}>
            <Tabs
              activeKey={diffusion}
              onChange={(key) => setDiffusion(key as DiffusionModel)}
              items={[
                { key: "IC", label: "IC 结果" },
                { key: "LT", label: "LT 结果" },
              ]}
            />
          </Card>

          <Card className="page-card" style={{ marginBottom: 16 }}>
            <Space>
              <Typography.Text strong>模型：</Typography.Text>
              <Select
                value={model}
                onChange={setModel}
                style={{ width: 180 }}
                options={modelOptions.map((m) => ({ value: m, label: modelLabelMap[m] ?? m }))}
              />
              <Typography.Text strong>前K：</Typography.Text>
              <Select
                value={k}
                onChange={setK}
                style={{ width: 120 }}
                options={[10, 20, 50, 100].map((x) => ({ value: x, label: x }))}
              />
            </Space>
          </Card>

          <Row gutter={[16, 16]}>
            <Col xs={24} lg={12}>
              <MetricsBarChart metrics={metricsQuery.data.metrics[diffusion] ?? {}} />
            </Col>
            <Col xs={24} lg={12}>
              <SpreadLineChart spread={metricsQuery.data.spread[diffusion] ?? {}} />
            </Col>
            <Col xs={24} lg={12}>
              <TopKChart metrics={metricsQuery.data.metrics[diffusion] ?? {}} />
            </Col>
            <Col xs={24} lg={12}>
              <Card className="chart-card" title="前K节点">
                <Table
                  rowKey={(row) => `${row.graph_id}-${row.node_id}`}
                  loading={rankingQuery.isLoading}
                  dataSource={rankingQuery.data?.items ?? []}
                  pagination={{
                    pageSize: 10,
                    showSizeChanger: true,
                    pageSizeOptions: [10, 20, 50],
                    showTotal: (total) => `共 ${total} 条`,
                  }}
                  columns={[
                    { title: "图", dataIndex: "graph_id" },
                    { title: "节点", dataIndex: "node_id" },
                    {
                      title: "得分",
                      dataIndex: "score",
                      render: (value: number) => value.toFixed(4),
                    },
                  ]}
                />
              </Card>
            </Col>
          </Row>

          <Modal
            title={`网络视图（${diffusion} / 图 0）- ${modelLabelMap[model] ?? model}`}
            open={graphModalOpen}
            onCancel={() => setGraphModalOpen(false)}
            footer={null}
            width={980}
            destroyOnClose
          >
            {graphQuery.isLoading ? <Spin /> : null}
            {!graphQuery.isLoading && graphQuery.data ? <NetworkGraph graph={graphQuery.data} /> : null}
          </Modal>

          <Modal
            title="历史实验记录"
            open={historyModalOpen}
            onCancel={() => setHistoryModalOpen(false)}
            footer={null}
            width={980}
            destroyOnClose
          >
            <Table
              rowKey={(row) => row.experiment_id}
              size="small"
              loading={historyQuery.isLoading}
              pagination={{
                pageSize: 8,
                showSizeChanger: true,
                pageSizeOptions: [8, 20, 50],
                showTotal: (total) => `共 ${total} 条`,
              }}
              dataSource={historyItems}
              columns={[
                {
                  title: "实验 ID",
                  dataIndex: "experiment_id",
                  render: (value: string) => (
                    <Button type="link" onClick={() => navigate(`/experiments/${value}`)}>
                      {value}
                    </Button>
                  ),
                },
                { title: "状态", dataIndex: "status" },
                { title: "创建时间", dataIndex: "created_at" },
              ]}
            />
          </Modal>
        </>
      )}
    </div>
  );
}

export default ExperimentDetailPage;
