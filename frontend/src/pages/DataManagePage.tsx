import { useMutation, useQuery, useQueryClient } from "@tanstack/react-query";
import { DeleteOutlined } from "@ant-design/icons";
import { Button, Card, message, Popconfirm, Table, Tabs, Tag, Typography } from "antd";
import { Link } from "react-router-dom";
import { deleteDataset, deleteExperiment, listDatasets, listExperiments } from "../api/client";

function statusTag(status: string) {
  const labelMap: Record<string, string> = {
    succeeded: "已完成",
    ready: "就绪",
    failed: "失败",
    running: "运行中",
    queued: "排队中",
  };
  const label = labelMap[status] ?? status;
  if (status === "succeeded" || status === "ready") {
    return <Tag color="success">{label}</Tag>;
  }
  if (status === "failed") {
    return <Tag color="error">{label}</Tag>;
  }
  return <Tag color="processing">{label}</Tag>;
}

function DataManagePage() {
  const queryClient = useQueryClient();
  const [messageApi, contextHolder] = message.useMessage();

  const datasetsQuery = useQuery({ queryKey: ["datasets", 100], queryFn: () => listDatasets(100) });
  const experimentsQuery = useQuery({ queryKey: ["experiments", 100], queryFn: () => listExperiments(100) });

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
      <Typography.Title level={3}>数据管理</Typography.Title>
      <Card className="page-card">
        <Tabs
          defaultActiveKey="datasets"
          items={[
            {
              key: "datasets",
              label: "数据集",
              children: (
                <Table
                  rowKey="dataset_id"
                  loading={datasetsQuery.isLoading}
                  dataSource={datasetsQuery.data ?? []}
                  pagination={{
                    pageSize: 10,
                    showSizeChanger: true,
                    pageSizeOptions: [10, 20, 50],
                    showTotal: (total) => `共 ${total} 条`,
                  }}
                  columns={[
                    {
                      title: "数据集 ID",
                      dataIndex: "dataset_id",
                      render: (value: string) => <Link to={`/datasets/${value}`}>{value}</Link>,
                    },
                    {
                      title: "状态",
                      dataIndex: "status",
                      render: (value: string) => statusTag(value),
                    },
                    {
                      title: "节点数",
                      render: (_, row) => row.stats?.node_count ?? "-",
                    },
                    {
                      title: "操作",
                      render: (_, row) => (
                        <Popconfirm
                          title="确认删除该数据集？"
                          description="将同时删除关联实验和结果文件，此操作不可恢复。"
                          okText="删除"
                          cancelText="取消"
                          onConfirm={() => deleteDatasetMutation.mutate(row.dataset_id)}
                        >
                          <Button
                            danger
                            icon={<DeleteOutlined />}
                            aria-label="删除数据集"
                            loading={deleteDatasetMutation.isPending}
                          />
                        </Popconfirm>
                      ),
                    },
                  ]}
                />
              ),
            },
            {
              key: "experiments",
              label: "实验",
              children: (
                <Table
                  rowKey="experiment_id"
                  loading={experimentsQuery.isLoading}
                  dataSource={experimentsQuery.data ?? []}
                  pagination={{
                    pageSize: 10,
                    showSizeChanger: true,
                    pageSizeOptions: [10, 20, 50],
                    showTotal: (total) => `共 ${total} 条`,
                  }}
                  columns={[
                    {
                      title: "实验 ID",
                      dataIndex: "experiment_id",
                      render: (value: string) => <Link to={`/experiments/${value}`}>{value}</Link>,
                    },
                    {
                      title: "数据集 ID",
                      dataIndex: "dataset_id",
                      render: (value: string) => <Link to={`/datasets/${value}`}>{value}</Link>,
                    },
                    {
                      title: "状态",
                      dataIndex: "status",
                      render: (value: string) => statusTag(value),
                    },
                    {
                      title: "操作",
                      render: (_, row) => (
                        <Popconfirm
                          title="确认删除该实验？"
                          description="将删除实验结果文件，此操作不可恢复。"
                          okText="删除"
                          cancelText="取消"
                          onConfirm={() => deleteExperimentMutation.mutate(row.experiment_id)}
                        >
                          <Button
                            danger
                            icon={<DeleteOutlined />}
                            aria-label="删除实验"
                            loading={deleteExperimentMutation.isPending}
                          />
                        </Popconfirm>
                      ),
                    },
                  ]}
                />
              ),
            },
          ]}
        />
      </Card>
    </div>
  );
}

export default DataManagePage;
