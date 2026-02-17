import { useMemo, useState } from "react";
import { useMutation, useQuery, useQueryClient } from "@tanstack/react-query";
import { CheckCircleOutlined, CloseCircleOutlined, DeleteOutlined, SearchOutlined, SyncOutlined } from "@ant-design/icons";
import { Button, Card, Empty, Input, message, Popconfirm, Table, Tabs, Tag, Typography } from "antd";
import { Link } from "react-router-dom";
import { deleteDataset, deleteExperiment, listDatasets, listExperiments } from "../api/client";

interface DatasetItem {
  dataset_id: string;
  status: string;
  stats?: {
    node_count?: number;
  };
  created_at?: string;
}

interface ExperimentItem {
  experiment_id: string;
  dataset_id: string;
  status: string;
  created_at?: string;
}

function StatusTag({ status }: { status: string }) {
  const config: Record<string, { label: string; icon: React.ReactNode; color: string; bg: string }> = {
    succeeded: { label: "已完成", icon: <CheckCircleOutlined />, color: "#1b7f46", bg: "#e6f4ea" },
    ready: { label: "就绪", icon: <CheckCircleOutlined />, color: "#1b7f46", bg: "#e6f4ea" },
    failed: { label: "失败", icon: <CloseCircleOutlined />, color: "#b42318", bg: "#fef3f2" },
    running: { label: "运行中", icon: <SyncOutlined spin />, color: "#b36b00", bg: "#fff7e6" },
    queued: { label: "排队中", icon: <SyncOutlined />, color: "#6b7280", bg: "#f3f4f6" },
  };
  const c = config[status] ?? { label: status, icon: null, color: "#6b7280", bg: "#f3f4f6" };
  return (
    <Tag
      icon={c.icon}
      style={{
        color: c.color,
        background: c.bg,
        border: "none",
        borderRadius: 6,
        padding: "2px 10px",
        fontWeight: 500,
      }}
    >
      {c.label}
    </Tag>
  );
}

function DataManagePage() {
  const queryClient = useQueryClient();
  const [messageApi, contextHolder] = message.useMessage();
  const [datasetSearch, setDatasetSearch] = useState("");
  const [experimentSearch, setExperimentSearch] = useState("");

  const datasetsQuery = useQuery({ queryKey: ["datasets", 100], queryFn: () => listDatasets(100) });
  const experimentsQuery = useQuery({ queryKey: ["experiments", 100], queryFn: () => listExperiments(100) });

  const filteredDatasets = useMemo(() => {
    const data = datasetsQuery.data ?? [];
    if (!datasetSearch) return data;
    return data.filter((d: DatasetItem) => d.dataset_id.toLowerCase().includes(datasetSearch.toLowerCase()));
  }, [datasetsQuery.data, datasetSearch]);

  const filteredExperiments = useMemo(() => {
    const data = experimentsQuery.data ?? [];
    if (!experimentSearch) return data;
    return data.filter(
      (e: ExperimentItem) =>
        e.experiment_id.toLowerCase().includes(experimentSearch.toLowerCase()) ||
        e.dataset_id.toLowerCase().includes(experimentSearch.toLowerCase()),
    );
  }, [experimentsQuery.data, experimentSearch]);

  const deleteDatasetMutation = useMutation({
    mutationFn: deleteDataset,
    onSuccess: (data, datasetId) => {
      messageApi.success(`已删除数据集 ${datasetId}（同时删除实验 ${data.deleted_experiments} 条）`);
      queryClient.invalidateQueries({ queryKey: ["datasets"] });
      queryClient.invalidateQueries({ queryKey: ["experiments"] });
    },
    onError: () => {
      messageApi.error("删除数据集失败");
    },
  });

  const deleteExperimentMutation = useMutation({
    mutationFn: deleteExperiment,
    onSuccess: (_, experimentId) => {
      messageApi.success(`已删除实验 ${experimentId}`);
      queryClient.invalidateQueries({ queryKey: ["experiments"] });
    },
    onError: () => {
      messageApi.error("删除实验失败");
    },
  });

  return (
    <div>
      {contextHolder}
      <Typography.Title level={3} style={{ marginBottom: 20, fontFamily: '"Space Grotesk", sans-serif' }}>
        数据管理
      </Typography.Title>

      <Card className="page-card">
        <Tabs
          defaultActiveKey="datasets"
          items={[
            {
              key: "datasets",
              label: "数据集",
              children: (
                <div>
                  <div style={{ marginBottom: 16, display: "flex", justifyContent: "space-between", alignItems: "center" }}>
                    <Input
                      placeholder="搜索数据集 ID..."
                      prefix={<SearchOutlined style={{ color: "#9ca3af" }} />}
                      value={datasetSearch}
                      onChange={(e) => setDatasetSearch(e.target.value)}
                      style={{ width: 280 }}
                      allowClear
                    />
                  </div>
                  <Table
                    rowKey="dataset_id"
                    loading={datasetsQuery.isLoading}
                    dataSource={filteredDatasets}
                    locale={{
                      emptyText: (
                        <Empty
                          image={Empty.PRESENTED_IMAGE_SIMPLE}
                          description="暂无数据集"
                          style={{ padding: "40px 0" }}
                        />
                      ),
                    }}
                    pagination={{
                      pageSize: 10,
                      showSizeChanger: true,
                      pageSizeOptions: [10, 20, 50],
                      showTotal: (total: number) => `共 ${total} 条`,
                    }}
                    columns={[
                      {
                        title: "数据集 ID",
                        dataIndex: "dataset_id",
                        render: (value: string) => (
                          <Link to={`/datasets/${value}`} style={{ fontFamily: '"IBM Plex Sans", monospace', fontWeight: 500 }}>
                            {value}
                          </Link>
                        ),
                      },
                      {
                        title: "状态",
                        dataIndex: "status",
                        render: (value: string) => <StatusTag status={value} />,
                      },
                      {
                        title: "节点数",
                        dataIndex: ["stats", "node_count"],
                        render: (v: number) => v?.toLocaleString() ?? "-",
                      },
                      {
                        title: "操作",
                        render: (_: unknown, row: DatasetItem) => (
                          <Popconfirm
                            title="确认删除该数据集？"
                            description="将同时删除关联实验和结果文件，此操作不可恢复。"
                            okText="删除"
                            cancelText="取消"
                            onConfirm={() => deleteDatasetMutation.mutate(row.dataset_id)}
                          >
                            <Button
                              danger
                              type="text"
                              icon={<DeleteOutlined />}
                              aria-label="删除数据集"
                              loading={deleteDatasetMutation.isPending}
                            />
                          </Popconfirm>
                        ),
                      },
                    ]}
                  />
                </div>
              ),
            },
            {
              key: "experiments",
              label: "实验",
              children: (
                <div>
                  <div style={{ marginBottom: 16, display: "flex", justifyContent: "space-between", alignItems: "center" }}>
                    <Input
                      placeholder="搜索实验或数据集 ID..."
                      prefix={<SearchOutlined style={{ color: "#9ca3af" }} />}
                      value={experimentSearch}
                      onChange={(e) => setExperimentSearch(e.target.value)}
                      style={{ width: 280 }}
                      allowClear
                    />
                  </div>
                  <Table
                    rowKey="experiment_id"
                    loading={experimentsQuery.isLoading}
                    dataSource={filteredExperiments}
                    locale={{
                      emptyText: (
                        <Empty
                          image={Empty.PRESENTED_IMAGE_SIMPLE}
                          description="暂无实验"
                          style={{ padding: "40px 0" }}
                        />
                      ),
                    }}
                    pagination={{
                      pageSize: 10,
                      showSizeChanger: true,
                      pageSizeOptions: [10, 20, 50],
                      showTotal: (total: number) => `共 ${total} 条`,
                    }}
                    columns={[
                      {
                        title: "实验 ID",
                        dataIndex: "experiment_id",
                        render: (value: string) => (
                          <Link to={`/experiments/${value}`} style={{ fontFamily: '"IBM Plex Sans", monospace', fontWeight: 500 }}>
                            {value}
                          </Link>
                        ),
                      },
                      {
                        title: "数据集 ID",
                        dataIndex: "dataset_id",
                        render: (value: string) => (
                          <Link to={`/datasets/${value}`} style={{ fontFamily: '"IBM Plex Sans", monospace', fontWeight: 500 }}>
                            {value}
                          </Link>
                        ),
                      },
                      {
                        title: "状态",
                        dataIndex: "status",
                        render: (value: string) => <StatusTag status={value} />,
                      },
                      {
                        title: "操作",
                        render: (_: unknown, row: ExperimentItem) => (
                          <Popconfirm
                            title="确认删除该实验？"
                            description="将删除实验结果文件，此操作不可恢复。"
                            okText="删除"
                            cancelText="取消"
                            onConfirm={() => deleteExperimentMutation.mutate(row.experiment_id)}
                          >
                            <Button
                              danger
                              type="text"
                              icon={<DeleteOutlined />}
                              aria-label="删除实验"
                              loading={deleteExperimentMutation.isPending}
                            />
                          </Popconfirm>
                        ),
                      },
                    ]}
                  />
                </div>
              ),
            },
          ]}
        />
      </Card>
    </div>
  );
}

export default DataManagePage;
