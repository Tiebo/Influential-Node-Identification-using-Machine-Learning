import { useMutation } from "@tanstack/react-query";
import { Button, Card, Form, InputNumber, Select, Space, Typography, message } from "antd";
import { createDataset } from "../api/client";
import type { CreateDatasetRequest } from "../api/types";

function DatasetCreatePage() {
  const [form] = Form.useForm<CreateDatasetRequest>();
  const [messageApi, contextHolder] = message.useMessage();

  const mutation = useMutation({
    mutationFn: createDataset,
    onSuccess: (data) => {
      messageApi.success(`数据集创建成功：${data.dataset_id}`);
      form.resetFields();
    },
    onError: () => {
      messageApi.error("数据集创建失败");
    },
  });

  return (
    <div>
      {contextHolder}
      <Typography.Title level={3}>创建数据集</Typography.Title>
      <Card className="page-card" style={{ maxWidth: 760 }}>
        <Form
          form={form}
          layout="vertical"
          initialValues={{
            graph_type: "ER",
            node_count: 1000,
            graph_count: 1,
            seed: 42,
            diffusion_model: "IC",
            mc_runs: 8,
          }}
          onFinish={(values) => mutation.mutate({ ...values, graph_count: 1 })}
        >
          <Form.Item name="graph_type" label="图类型" rules={[{ required: true }]}>
            <Select
              options={[
                { label: "ER（随机图）", value: "ER" },
                { label: "BA（无标度图）", value: "BA" },
                { label: "WS（小世界图）", value: "WS" },
              ]}
            />
          </Form.Item>

          <Space size={16} wrap>
            <Form.Item name="node_count" label="节点数" rules={[{ required: true }]}>
              <InputNumber min={50} max={20000} />
            </Form.Item>
            <Form.Item name="graph_count" label="图数量（固定）" rules={[{ required: true }]}>
              <InputNumber min={1} max={1} disabled />
            </Form.Item>
            <Form.Item name="seed" label="随机种子" rules={[{ required: true }]}>
              <InputNumber min={0} />
            </Form.Item>
            <Form.Item name="mc_runs" label="仿真轮次（MC）" rules={[{ required: true }]}>
              <InputNumber min={1} max={100} />
            </Form.Item>
          </Space>

          <Form.Item name="diffusion_model" label="扩散模型" rules={[{ required: true }]}>
            <Select
              options={[
                { label: "IC（独立级联）", value: "IC" },
                { label: "LT（线性阈值）", value: "LT" },
              ]}
            />
          </Form.Item>

          <Button type="primary" htmlType="submit" loading={mutation.isPending}>
            创建数据集
          </Button>
        </Form>
      </Card>
    </div>
  );
}

export default DatasetCreatePage;
