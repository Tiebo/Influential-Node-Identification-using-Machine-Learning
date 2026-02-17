import { useEffect, useMemo, useState } from "react";
import { useQuery } from "@tanstack/react-query";
import {
  Button,
  Card,
  Col,
  Modal,
  Row,
  Select,
  Slider,
  Spin,
  Statistic,
  Switch,
  Table,
  Typography,
} from "antd";
import ReactECharts from "echarts-for-react";
import CytoscapeComponent from "react-cytoscapejs";
import { useNavigate, useParams } from "react-router-dom";
import { getDataset, getDatasetPreview } from "../api/client";
import type { DiffusionModel } from "../api/types";

type NodeMetricKey =
  | "influence_ic"
  | "influence_lt"
  | "degree_centrality"
  | "kshell"
  | "betweenness_centrality"
  | "closeness_centrality"
  | "eigenvector_centrality";
type PaletteKey = "green" | "ocean" | "sunset";
type DatasetVisSettings = {
  graphId: number;
  nodeMetric: NodeMetricKey;
  palette: PaletteKey;
  nodeSizeRange: [number, number];
  edgeWidth: number;
  edgeOpacity: number;
  topBorderWidth: number;
  showLabels: boolean;
};

const VIS_SETTINGS_KEY = "dataset_vis_settings_v1";
const DEFAULT_VIS_SETTINGS: DatasetVisSettings = {
  graphId: 0,
  nodeMetric: "influence_ic",
  palette: "green",
  nodeSizeRange: [12, 40],
  edgeWidth: 0.7,
  edgeOpacity: 0.35,
  topBorderWidth: 2,
  showLabels: false,
};

const PALETTES: Record<PaletteKey, { low: string; mid: string; high: string; edge: string }> = {
  green: { low: "#b8debf", mid: "#4b9b65", high: "#0f4b34", edge: "#94b99f" },
  ocean: { low: "#b8deef", mid: "#4e9ec8", high: "#1d4f73", edge: "#8caec5" },
  sunset: { low: "#ffd2ba", mid: "#f08a5b", high: "#a8452e", edge: "#d1a08f" },
};

function hexToRgb(hex: string): [number, number, number] {
  const clean = hex.replace("#", "");
  const intVal = Number.parseInt(clean, 16);
  return [(intVal >> 16) & 255, (intVal >> 8) & 255, intVal & 255];
}

function rgbToHex(r: number, g: number, b: number): string {
  const toHex = (v: number) => Math.round(v).toString(16).padStart(2, "0");
  return `#${toHex(r)}${toHex(g)}${toHex(b)}`;
}

function blend(a: string, b: string, t: number): string {
  const [ar, ag, ab] = hexToRgb(a);
  const [br, bg, bb] = hexToRgb(b);
  const clamped = Math.min(1, Math.max(0, t));
  return rgbToHex(ar + (br - ar) * clamped, ag + (bg - ag) * clamped, ab + (bb - ab) * clamped);
}

function metricColor(value: number, min: number, max: number, palette: PaletteKey): string {
  const range = Math.max(max - min, 1e-6);
  const n = (value - min) / range;
  const p = PALETTES[palette];
  if (n <= 0.5) {
    return blend(p.low, p.mid, n * 2);
  }
  return blend(p.mid, p.high, (n - 0.5) * 2);
}

function loadSettings(): DatasetVisSettings {
  if (typeof window === "undefined") {
    return DEFAULT_VIS_SETTINGS;
  }

  try {
    const raw = window.localStorage.getItem(VIS_SETTINGS_KEY);
    if (!raw) {
      return DEFAULT_VIS_SETTINGS;
    }
    const parsed = JSON.parse(raw) as Partial<DatasetVisSettings>;
    return {
      graphId: Number.isFinite(parsed.graphId) ? Number(parsed.graphId) : DEFAULT_VIS_SETTINGS.graphId,
      nodeMetric:
        parsed.nodeMetric &&
          [
            "influence_ic",
            "influence_lt",
            "degree_centrality",
            "kshell",
            "betweenness_centrality",
            "closeness_centrality",
            "eigenvector_centrality",
          ].includes(parsed.nodeMetric)
          ? (parsed.nodeMetric as NodeMetricKey)
          : DEFAULT_VIS_SETTINGS.nodeMetric,
      palette:
        parsed.palette && ["green", "ocean", "sunset"].includes(parsed.palette)
          ? parsed.palette
          : DEFAULT_VIS_SETTINGS.palette,
      nodeSizeRange:
        Array.isArray(parsed.nodeSizeRange) &&
          parsed.nodeSizeRange.length === 2 &&
          parsed.nodeSizeRange.every((x) => Number.isFinite(x))
          ? [Number(parsed.nodeSizeRange[0]), Number(parsed.nodeSizeRange[1])]
          : DEFAULT_VIS_SETTINGS.nodeSizeRange,
      edgeWidth: Number.isFinite(parsed.edgeWidth) ? Number(parsed.edgeWidth) : DEFAULT_VIS_SETTINGS.edgeWidth,
      edgeOpacity: Number.isFinite(parsed.edgeOpacity) ? Number(parsed.edgeOpacity) : DEFAULT_VIS_SETTINGS.edgeOpacity,
      topBorderWidth: Number.isFinite(parsed.topBorderWidth)
        ? Number(parsed.topBorderWidth)
        : DEFAULT_VIS_SETTINGS.topBorderWidth,
      showLabels: Boolean(parsed.showLabels),
    };
  } catch {
    return DEFAULT_VIS_SETTINGS;
  }
}

function DatasetDetailPage() {
  const { id = "" } = useParams();
  const navigate = useNavigate();
  const initialSettings = useMemo(loadSettings, []);
  const [graphId, setGraphId] = useState<number>(initialSettings.graphId);
  const [nodeMetric, setNodeMetric] = useState<NodeMetricKey>(initialSettings.nodeMetric);
  const [palette, setPalette] = useState<PaletteKey>(initialSettings.palette);
  const [nodeSizeRange, setNodeSizeRange] = useState<[number, number]>(initialSettings.nodeSizeRange);
  const [edgeWidth, setEdgeWidth] = useState<number>(initialSettings.edgeWidth);
  const [edgeOpacity, setEdgeOpacity] = useState<number>(initialSettings.edgeOpacity);
  const [topBorderWidth, setTopBorderWidth] = useState<number>(initialSettings.topBorderWidth);
  const [showLabels, setShowLabels] = useState<boolean>(initialSettings.showLabels);
  const [isControlsOpen, setIsControlsOpen] = useState<boolean>(false);
  const [diffusion, setDiffusion] = useState<DiffusionModel>("IC");

  const datasetQuery = useQuery({
    queryKey: ["dataset", id],
    queryFn: () => getDataset(id),
    enabled: Boolean(id),
  });

  const previewQuery = useQuery({
    queryKey: ["dataset-preview", id, graphId],
    queryFn: () => getDatasetPreview(id, graphId, 400),
    enabled: Boolean(id),
  });

  const preview = previewQuery.data;
  const graphCount = Number(datasetQuery.data?.stats?.graph_count ?? 1);

  useEffect(() => {
    const safeGraphId = Math.min(Math.max(graphId, 0), Math.max(graphCount - 1, 0));
    if (safeGraphId !== graphId) {
      setGraphId(safeGraphId);
      return;
    }
    if (typeof window === "undefined") {
      return;
    }
    const payload: DatasetVisSettings = {
      graphId,
      nodeMetric,
      palette,
      nodeSizeRange,
      edgeWidth,
      edgeOpacity,
      topBorderWidth,
      showLabels,
    };
    window.localStorage.setItem(VIS_SETTINGS_KEY, JSON.stringify(payload));
  }, [edgeOpacity, edgeWidth, graphCount, graphId, nodeMetric, nodeSizeRange, palette, showLabels, topBorderWidth]);

  const elements = useMemo(() => {
    if (!preview) return [];
    const metricValues = preview.nodes.map((node) => Number(node[nodeMetric] ?? 0));
    const minMetric = Math.min(...metricValues);
    const maxMetric = Math.max(...metricValues);
    const sizeRange = Math.max(maxMetric - minMetric, 1e-6);

    return [
      ...preview.nodes.map((node) => {
        const score = Number(node[nodeMetric] ?? 0);
        const normalized = (score - minMetric) / sizeRange;
        const size = nodeSizeRange[0] + (nodeSizeRange[1] - nodeSizeRange[0]) * normalized;
        return {
          data: {
            id: node.id,
            label: node.label,
            score,
            size,
            color: metricColor(score, minMetric, maxMetric, palette),
            isTop: diffusion === "IC" ? node.label_key_ic : node.label_key_lt,
          },
          position: { x: node.x ?? 0, y: node.y ?? 0 },
        };
      }),
      ...preview.edges.map((edge) => ({
        data: { id: edge.id, source: edge.source, target: edge.target },
      })),
    ];
  }, [diffusion, nodeMetric, nodeSizeRange, palette, preview]);

  return (
    <div>
      <Typography.Title level={3}>数据集可视化</Typography.Title>
      <Card className="page-card" style={{ marginBottom: 16 }}>
        <Row gutter={16} align="middle">
          <Col>
            <Typography.Text strong>数据集 ID：{id}</Typography.Text>
          </Col>

          <Col>
            <Typography.Text strong>扩散维度：</Typography.Text>
          </Col>
          <Col>
            <Select
              value={diffusion}
              onChange={(value) => {
                setDiffusion(value);
                setNodeMetric(value === "IC" ? "influence_ic" : "influence_lt");
              }}
              options={[
                { label: "IC", value: "IC" },
                { label: "LT", value: "LT" },
              ]}
              style={{ width: 120 }}
            />
          </Col>
          <Col>
            <Button type="primary" onClick={() => navigate(`/experiments/new?dataset_id=${id}`)}>
              创建实验
            </Button>
          </Col>
          <Col>
            <Button onClick={() => navigate(`/datasets/${id}/graph-stats`)}>图数据分析</Button>
          </Col>
          <Col>
            <Button onClick={() => setIsControlsOpen(true)}>可视化设置</Button>
          </Col>
        </Row>
      </Card>

      <Modal
        title="可视化设置"
        open={isControlsOpen}
        onCancel={() => setIsControlsOpen(false)}
        onOk={() => setIsControlsOpen(false)}
        okText="完成"
        width={860}
      >
        <Row gutter={[20, 12]}>
          <Col xs={24} md={8}>
            <Typography.Text strong>节点指标</Typography.Text>
            <Select
              value={nodeMetric}
              onChange={setNodeMetric}
              style={{ width: "100%", marginTop: 6 }}
              options={[
                { label: "影响力（IC）", value: "influence_ic" },
                { label: "影响力（LT）", value: "influence_lt" },
                { label: "度中心性（Degree）", value: "degree_centrality" },
                { label: "K-shell", value: "kshell" },
                { label: "介数中心性（Betweenness）", value: "betweenness_centrality" },
                { label: "接近中心性（Closeness）", value: "closeness_centrality" },
                { label: "特征向量中心性（Eigenvector）", value: "eigenvector_centrality" },
              ]}
            />
          </Col>
          <Col xs={24} md={8}>
            <Typography.Text strong>配色方案</Typography.Text>
            <Select
              value={palette}
              onChange={setPalette}
              style={{ width: "100%", marginTop: 6 }}
              options={[
                { label: "绿色", value: "green" },
                { label: "海洋", value: "ocean" },
                { label: "日落", value: "sunset" },
              ]}
            />
          </Col>
          <Col xs={24} md={8}>
            <Typography.Text strong>显示标签</Typography.Text>
            <div style={{ marginTop: 10 }}>
              <Switch checked={showLabels} onChange={setShowLabels} />
            </div>
          </Col>

          <Col xs={24} md={12}>
            <Typography.Text strong>节点大小范围</Typography.Text>
            <Slider
              range
              min={6}
              max={80}
              value={nodeSizeRange}
              onChange={(value) => setNodeSizeRange(value as [number, number])}
            />
          </Col>
          <Col xs={24} md={12}>
            <Typography.Text strong>连线宽度</Typography.Text>
            <Slider min={0.2} max={6} step={0.1} value={edgeWidth} onChange={setEdgeWidth} />
          </Col>
          <Col xs={24} md={12}>
            <Typography.Text strong>连线透明度</Typography.Text>
            <Slider min={0.05} max={1} step={0.05} value={edgeOpacity} onChange={setEdgeOpacity} />
          </Col>
          <Col xs={24} md={12}>
            <Typography.Text strong>关键节点边框粗细</Typography.Text>
            <Slider min={0} max={8} step={0.5} value={topBorderWidth} onChange={setTopBorderWidth} />
          </Col>
        </Row>
      </Modal>

      {previewQuery.isLoading || !preview ? (
        <Spin />
      ) : (
        <>
          <Row gutter={[16, 16]} style={{ marginBottom: 16 }}>
            <Col xs={24} md={6}>
              <Card className="page-card"><Statistic title="节点数" value={preview.node_count} /></Card>
            </Col>
            <Col xs={24} md={6}>
              <Card className="page-card"><Statistic title="边数" value={preview.edge_count} /></Card>
            </Col>
            <Col xs={24} md={6}>
              <Card className="page-card">
                <Statistic title={`平均影响力（${diffusion}）`} value={preview.summary[diffusion].avg_influence} precision={4} />
              </Card>
            </Col>
            <Col xs={24} md={6}>
              <Card className="page-card">
                <Statistic title={`关键节点占比（${diffusion}）`} value={preview.summary[diffusion].positive_ratio} precision={4} />
              </Card>
            </Col>
          </Row>

          <Row gutter={[16, 16]}>
            <Col xs={24} lg={16}>
              <Card className="page-card" title="网络图">
                <CytoscapeComponent
                  elements={elements}
                  layout={{ name: "preset", fit: true, padding: 20, animate: false }}
                  stylesheet={[
                    {
                      selector: "node",
                      style: {
                        label: showLabels ? "data(label)" : "",
                        width: "data(size)",
                        height: "data(size)",
                        "background-color": "data(color)",
                        color: "#ffffff",
                        "font-size": 9,
                        "text-valign": "center",
                      },
                    },
                    {
                      selector: "node[isTop = 1]",
                      style: {
                        "border-width": topBorderWidth,
                        "border-color": PALETTES[palette].high,
                      },
                    },
                    {
                      selector: "edge",
                      style: {
                        width: edgeWidth,
                        "line-color": PALETTES[palette].edge,
                        opacity: edgeOpacity,
                      },
                    },
                  ]}
                  style={{ width: "100%", height: "520px" }}
                />
              </Card>
            </Col>

            <Col xs={24} lg={8}>
              <Card className="page-card" title="影响力分布直方图" style={{ marginBottom: 16 }}>
                <ReactECharts
                  option={{
                    tooltip: { trigger: "axis" },
                    xAxis: {
                      type: "category",
                      data: preview.influence_histogram[diffusion].map(
                        (x) => `${x.bin_start.toFixed(4)}-${x.bin_end.toFixed(4)}`,
                      ),
                    },
                    yAxis: { type: "value" },
                    series: [
                      {
                        type: "bar",
                        data: preview.influence_histogram[diffusion].map((x) => x.count),
                        itemStyle: { color: "#3f7d55" },
                      },
                    ],
                  }}
                  style={{ height: 240 }}
                />
              </Card>

              <Card className="page-card" title="高影响力节点 Top 列表">
                <Table
                  rowKey={(row) => row.node_id}
                  pagination={{
                    pageSize: 8,
                    showSizeChanger: true,
                    pageSizeOptions: [8, 12, 20],
                    showTotal: (total) => `共 ${total} 条`,
                  }}
                  size="small"
                  dataSource={diffusion === "IC" ? preview.top_nodes_ic : preview.top_nodes_lt}
                  columns={[
                    { title: "节点", dataIndex: "node_id" },
                    {
                      title: "影响力",
                      dataIndex: "influence",
                      render: (v: number) => v.toFixed(4),
                    },
                    { title: "是否关键", dataIndex: "label_key" },
                  ]}
                />
              </Card>
            </Col>
          </Row>
        </>
      )}
    </div>
  );
}

export default DatasetDetailPage;
