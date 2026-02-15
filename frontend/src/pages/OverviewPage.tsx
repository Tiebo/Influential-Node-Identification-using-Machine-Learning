import { useQuery } from "@tanstack/react-query";
import { Card, Col, Row, Statistic, Table, Tag, Typography } from "antd";
import { Link } from "react-router-dom";
import { listDatasets, listExperiments } from "../api/client";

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

function OverviewPage() {
  const datasetsQuery = useQuery({ queryKey: ["datasets", 100], queryFn: () => listDatasets(100) });
  const experimentsQuery = useQuery({ queryKey: ["experiments", 100], queryFn: () => listExperiments(100) });

  const datasets = datasetsQuery.data ?? [];
  const experiments = experimentsQuery.data ?? [];

  return (
    <div>
      <Typography.Title level={3}>实验总览</Typography.Title>
      <Row gutter={16} style={{ marginBottom: 16 }}>
        <Col span={8}>
          <Card className="page-card">
            <Statistic title="数据集数量" value={datasets.length} />
          </Card>
        </Col>
        <Col span={8}>
          <Card className="page-card">
            <Statistic title="实验数量" value={experiments.length} />
          </Card>
        </Col>
        <Col span={8}>
          <Card className="page-card">
            <Statistic
              title="运行中"
              value={experiments.filter((x) => x.status === "running" || x.status === "queued").length}
            />
          </Card>
        </Col>
      </Row>

      <div className="section-grid">
        <Card className="page-card" title="最近数据集">
          <Table
            rowKey="dataset_id"
            pagination={{
              pageSize: 10,
              showSizeChanger: true,
              pageSizeOptions: [10, 20, 50],
              showTotal: (total) => `共 ${total} 条`,
            }}
            dataSource={datasets}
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
            ]}
          />
        </Card>

        <Card className="page-card" title="最近实验">
          <Table
            rowKey="experiment_id"
            pagination={{
              pageSize: 10,
              showSizeChanger: true,
              pageSizeOptions: [10, 20, 50],
              showTotal: (total) => `共 ${total} 条`,
            }}
            dataSource={experiments}
            columns={[
              {
                title: "实验 ID",
                dataIndex: "experiment_id",
                render: (value: string) => <Link to={`/experiments/${value}`}>{value}</Link>,
              },
              {
                title: "状态",
                dataIndex: "status",
                render: (value: string) => statusTag(value),
              },
              {
                title: "创建时间",
                dataIndex: "created_at",
                render: (value: string) => new Date(value).toLocaleString(),
              },
            ]}
          />
        </Card>
      </div>
    </div>
  );
}

export default OverviewPage;
