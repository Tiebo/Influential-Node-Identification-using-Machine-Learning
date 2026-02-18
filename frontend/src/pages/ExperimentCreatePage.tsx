import { useEffect } from "react";
import { useMutation, useQuery } from "@tanstack/react-query";
import {
  Button,
  Checkbox,
  Card,
  Divider,
  Form,
  InputNumber,
  Select,
  Space,
  Tag,
  Typography,
  message,
} from "antd";
import { useNavigate, useSearchParams } from "react-router-dom";
import { createExperiment, listDatasets } from "../api/client";
import type { CreateExperimentRequest, DiffusionModel } from "../api/types";

const BASELINE_MODEL_OPTIONS: { label: string; value: "degree" | "betweenness" | "closeness" | "eigenvector" | "kshell" }[] = [
  { label: "度中心性（degree）", value: "degree" },
  { label: "介数中心性（betweenness）", value: "betweenness" },
  { label: "接近中心性（closeness）", value: "closeness" },
  { label: "特征向量中心性（eigenvector）", value: "eigenvector" },
  { label: "K-shell（kshell）", value: "kshell" },
];

const ML_MODEL_OPTIONS: { label: string; value: "xgboost" | "lightgbm" | "graphsage" | "gat" }[] = [
  { label: "XGBoost（xgboost）", value: "xgboost" },
  { label: "LightGBM（lightgbm）", value: "lightgbm" },
  { label: "GraphSAGE（graphsage）", value: "graphsage" },
  { label: "GAT（gat）", value: "gat" },
];

type ExperimentFormValues = Omit<CreateExperimentRequest, "models"> & {
  baseline_models: Array<"degree" | "betweenness" | "closeness" | "eigenvector" | "kshell">;
  ml_models: Array<"xgboost" | "lightgbm" | "graphsage" | "gat">;
  diffusions: DiffusionModel[];
};

function ExperimentCreatePage() {
  const [form] = Form.useForm<ExperimentFormValues>();
  const [messageApi, contextHolder] = message.useMessage();
  const navigate = useNavigate();
  const [searchParams] = useSearchParams();
  const presetDatasetId = searchParams.get("dataset_id") ?? undefined;

  useEffect(() => {
    if (presetDatasetId) {
      form.setFieldsValue({ dataset_id: presetDatasetId });
    }
  }, [form, presetDatasetId]);

  const datasetsQuery = useQuery({
    queryKey: ["datasets", 100],
    queryFn: () => listDatasets(100),
  });

  const mutation = useMutation({
    mutationFn: createExperiment,
    onSuccess: (data) => {
      messageApi.success(`实验已入队：${data.experiment_id}`);
      navigate(`/experiments/${data.experiment_id}`);
    },
    onError: () => {
      messageApi.error("实验创建失败");
    },
  });

  const formatTo4 = (value?: string | number | null) => {
    if (value === undefined || value === null || value === "") {
      return "";
    }
    const num = Number(value);
    if (Number.isNaN(num)) {
      return "";
    }
    return num.toFixed(4);
  };

  const parseToNumber = (value?: string) => {
    if (!value) {
      return 0;
    }
    const parsed = Number.parseFloat(value.replace(/[^\d.-]/g, ""));
    return Number.isNaN(parsed) ? 0 : parsed;
  };

  const handleSubmit = (values: ExperimentFormValues) => {
    const models = [...(values.baseline_models ?? []), ...(values.ml_models ?? [])];
    if (models.length === 0) {
      messageApi.error("请至少选择一个方法");
      return;
    }
    const payload: CreateExperimentRequest = {
      dataset_id: values.dataset_id,
      task_type: "ranking",
      models,
      top_k: values.top_k,
      train_ratio: values.train_ratio,
      val_ratio: values.val_ratio,
      seed: values.seed,
      diffusions: values.diffusions,
    };
    mutation.mutate(payload);
  };

  return (
    <div>
      {contextHolder}
      <Typography.Title level={3}>创建实验</Typography.Title>
      <Card className="page-card" style={{ maxWidth: 860 }}>
        <Form
          form={form}
          layout="vertical"
          initialValues={{
            dataset_id: presetDatasetId,
            task_type: "ranking",
            baseline_models: BASELINE_MODEL_OPTIONS.map((x) => x.value),
            ml_models: [],
            top_k: 20,
            train_ratio: 0.7,
            val_ratio: 0.1,
            seed: 42,
            diffusions: ["IC", "LT"],
          }}
          onFinish={handleSubmit}
        >
          {presetDatasetId && (
            <Form.Item>
              <Typography.Text>
                已自动选择数据集：<Tag color="green">{presetDatasetId}</Tag>
              </Typography.Text>
            </Form.Item>
          )}
          <Form.Item name="dataset_id" label="数据集" rules={[{ required: true }]}>
            <Select
              placeholder="请选择数据集"
              loading={datasetsQuery.isLoading}
              options={(datasetsQuery.data ?? []).map((item) => ({
                value: item.dataset_id,
                label: `${item.dataset_id}（${item.stats?.node_count ?? "-"} 节点）`,
              }))}
            />
          </Form.Item>

          <Card size="small" style={{ marginBottom: 12 }}>
            <Typography.Text strong>基础方法（无需训练）</Typography.Text>
            <Form.Item name="baseline_models" style={{ marginTop: 10, marginBottom: 0 }}>
              <Checkbox.Group options={BASELINE_MODEL_OPTIONS} />
            </Form.Item>
          </Card>

          <Card size="small" style={{ marginBottom: 16 }}>
            <Typography.Text strong>机器学习方法（需要训练）</Typography.Text>
            <Form.Item name="ml_models" style={{ marginTop: 10, marginBottom: 0 }}>
              <Checkbox.Group options={ML_MODEL_OPTIONS} />
            </Form.Item>
          </Card>

          <Card size="small" style={{ marginBottom: 16 }}>
            <Typography.Text strong>扩散分析维度</Typography.Text>
            <Form.Item
              name="diffusions"
              style={{ marginTop: 10, marginBottom: 0 }}
              rules={[{ required: true, type: "array", min: 1, message: "请至少选择一个扩散模型" }]}
            >
              <Checkbox.Group
                options={[
                  { label: "IC（独立级联）", value: "IC" },
                  { label: "LT（线性阈值）", value: "LT" },
                ]}
              />
            </Form.Item>
          </Card>

          <Divider style={{ margin: "8px 0 16px" }} />

          <Space size={16} wrap>
            <Form.Item name="top_k" label="前K（关键节点数）" rules={[{ required: true }]}>
              <InputNumber min={1} max={1000} />
            </Form.Item>
            <Form.Item name="train_ratio" label="训练集比例" rules={[{ required: true }]}>
              <InputNumber<number>
                min={0.1}
                max={0.9}
                step={0.05}
                formatter={formatTo4}
                parser={parseToNumber}
              />
            </Form.Item>
            <Form.Item name="val_ratio" label="验证集比例" rules={[{ required: true }]}>
              <InputNumber<number>
                min={0}
                max={0.8}
                step={0.05}
                formatter={formatTo4}
                parser={parseToNumber}
              />
            </Form.Item>
            <Form.Item name="seed" label="随机种子" rules={[{ required: true }]}>
              <InputNumber min={0} />
            </Form.Item>
          </Space>

          <Button type="primary" htmlType="submit" loading={mutation.isPending}>
            提交实验
          </Button>
        </Form>
      </Card>
    </div>
  );
}

export default ExperimentCreatePage;
