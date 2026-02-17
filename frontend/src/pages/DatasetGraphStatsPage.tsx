import { useMemo, useState } from "react";
import { useQuery } from "@tanstack/react-query";
import { Card, Col, Descriptions, Row, Select, Spin, Statistic, Table, Tabs, Typography } from "antd";
import ReactECharts from "echarts-for-react";
import { useParams } from "react-router-dom";
import { getDataset, getDatasetPreview } from "../api/client";
import type { DiffusionModel } from "../api/types";

type MetricKey =
  | "degree_centrality"
  | "betweenness_centrality"
  | "closeness_centrality"
  | "eigenvector_centrality"
  | "kshell"
  | "influence_ic"
  | "influence_lt";

const METRIC_LABELS: Record<MetricKey, string> = {
  degree_centrality: "度中心性",
  betweenness_centrality: "介数中心性",
  closeness_centrality: "接近中心性",
  eigenvector_centrality: "特征向量中心性",
  kshell: "K-shell",
  influence_ic: "影响力（IC）",
  influence_lt: "影响力（LT）",
};

function to4(value: unknown): number {
  const num = Number(value ?? 0);
  if (!Number.isFinite(num)) {
    return 0;
  }
  return Number(num.toFixed(4));
}

function pearson(xs: number[], ys: number[]): number {
  const n = Math.min(xs.length, ys.length);
  if (n <= 1) return 0;
  const x = xs.slice(0, n);
  const y = ys.slice(0, n);
  const meanX = x.reduce((a, b) => a + b, 0) / n;
  const meanY = y.reduce((a, b) => a + b, 0) / n;
  let num = 0;
  let denX = 0;
  let denY = 0;
  for (let i = 0; i < n; i += 1) {
    const dx = x[i] - meanX;
    const dy = y[i] - meanY;
    num += dx * dy;
    denX += dx * dx;
    denY += dy * dy;
  }
  const den = Math.sqrt(denX * denY);
  if (!Number.isFinite(den) || den === 0) return 0;
  return num / den;
}

function sampleEvenly(nodes: string[], count: number): string[] {
  if (nodes.length <= count) return nodes;
  const step = nodes.length / count;
  const sampled: string[] = [];
  for (let i = 0; i < count; i += 1) {
    sampled.push(nodes[Math.floor(i * step)]);
  }
  return sampled;
}

function buildDescendingRankMap<T extends { id: string | number }>(
  nodes: T[],
  getValue: (node: T) => number,
): Map<string, number> {
  const ranked = [...nodes]
    .map((node) => ({ id: String(node.id), value: getValue(node) }))
    .sort((a, b) => b.value - a.value);

  const map = new Map<string, number>();
  let lastValue = Number.NaN;
  let lastRank = 0;

  ranked.forEach((item, index) => {
    if (index === 0 || item.value !== lastValue) {
      lastRank = index + 1;
      lastValue = item.value;
    }
    map.set(item.id, lastRank);
  });

  return map;
}

function DatasetGraphStatsPage() {
  const { id = "" } = useParams();
  const [diffusion, setDiffusion] = useState<DiffusionModel>("IC");

  const datasetQuery = useQuery({
    queryKey: ["dataset", id],
    queryFn: () => getDataset(id),
    enabled: Boolean(id),
  });

  const previewQuery = useQuery({
    queryKey: ["dataset-preview-analysis", id],
    queryFn: () => getDatasetPreview(id, 0, 3000),
    enabled: Boolean(id),
  });

  const preview = previewQuery.data;
  const influenceKey: "influence_ic" | "influence_lt" = diffusion === "IC" ? "influence_ic" : "influence_lt";
  const labelKey: "label_key_ic" | "label_key_lt" = diffusion === "IC" ? "label_key_ic" : "label_key_lt";

  const metricStats = useMemo(() => {
    if (!preview) return [];
    const keys: MetricKey[] = [
      "degree_centrality",
      "betweenness_centrality",
      "closeness_centrality",
      "eigenvector_centrality",
      "kshell",
      influenceKey,
    ];
    return keys.map((key) => {
      const values = preview.nodes.map((n) => to4(n[key]));
      const min = values.length ? Math.min(...values) : 0;
      const max = values.length ? Math.max(...values) : 0;
      const avg = values.length ? values.reduce((a, b) => a + b, 0) / values.length : 0;
      return {
        key,
        metric: METRIC_LABELS[key],
        min: to4(min),
        avg: to4(avg),
        max: to4(max),
      };
    });
  }, [influenceKey, preview]);

  const nodeRows = useMemo(() => {
    if (!preview) return [];
    const rankedIds = [...preview.nodes]
      .sort((a, b) => Number(b[influenceKey] ?? 0) - Number(a[influenceKey] ?? 0))
      .map((node, index) => [String(node.id), index + 1] as const);
    const rankMap = new Map<string, number>(rankedIds);
    const degreeRankMap = buildDescendingRankMap(preview.nodes, (node) => Number(node.degree_centrality ?? 0));
    const betweennessRankMap = buildDescendingRankMap(preview.nodes, (node) => Number(node.betweenness_centrality ?? 0));
    const closenessRankMap = buildDescendingRankMap(preview.nodes, (node) => Number(node.closeness_centrality ?? 0));
    const eigenvectorRankMap = buildDescendingRankMap(preview.nodes, (node) => Number(node.eigenvector_centrality ?? 0));
    const kshellRankMap = buildDescendingRankMap(preview.nodes, (node) => Number(node.kshell ?? 0));

    return preview.nodes.map((node) => ({
      node_id: Number(node.id),
      influence_rank: rankMap.get(String(node.id)) ?? 0,
      influence: to4(node[influenceKey]),
      degree_centrality: to4(node.degree_centrality),
      degree_rank: degreeRankMap.get(String(node.id)) ?? 0,
      betweenness_centrality: to4(node.betweenness_centrality),
      betweenness_rank: betweennessRankMap.get(String(node.id)) ?? 0,
      closeness_centrality: to4(node.closeness_centrality),
      closeness_rank: closenessRankMap.get(String(node.id)) ?? 0,
      eigenvector_centrality: to4(node.eigenvector_centrality),
      eigenvector_rank: eigenvectorRankMap.get(String(node.id)) ?? 0,
      kshell: to4(node.kshell),
      kshell_rank: kshellRankMap.get(String(node.id)) ?? 0,
      label_key: node[labelKey],
    }));
  }, [influenceKey, labelKey, preview]);

  const corrHeatmapOption = useMemo(() => {
    if (!preview) return {};
    const keys: MetricKey[] = [
      "degree_centrality",
      "betweenness_centrality",
      "closeness_centrality",
      "eigenvector_centrality",
      "kshell",
      influenceKey,
    ];
    const labels = keys.map((k) => METRIC_LABELS[k]);
    const seriesData: [number, number, number][] = [];
    for (let i = 0; i < keys.length; i += 1) {
      for (let j = 0; j < keys.length; j += 1) {
        const a = preview.nodes.map((n) => to4(n[keys[i]]));
        const b = preview.nodes.map((n) => to4(n[keys[j]]));
        seriesData.push([i, j, to4(pearson(a, b))]);
      }
    }
    return {
      tooltip: {
        position: "top",
        formatter: (params: { data: [number, number, number] }) => {
          const [i, j, v] = params.data;
          return `${labels[i]} vs ${labels[j]}: ${Number(v).toFixed(4)}`;
        },
      },
      xAxis: { type: "category", data: labels, splitArea: { show: true } },
      yAxis: { type: "category", data: labels, splitArea: { show: true } },
      visualMap: {
        min: -1,
        max: 1,
        calculable: true,
        orient: "horizontal",
        left: "center",
        bottom: 0,
      },
      series: [
        {
          type: "heatmap",
          data: seriesData,
          label: { show: true, formatter: (p: { data: [number, number, number] }) => p.data[2].toFixed(2) },
          emphasis: { itemStyle: { shadowBlur: 10, shadowColor: "rgba(0, 0, 0, 0.5)" } },
        },
      ],
    };
  }, [influenceKey, preview]);

  const networkSummary = useMemo(() => {
    if (!preview) {
      return {
        density: 0,
        avgDegree: 0,
        componentCount: 0,
        largestComponentRatio: 0,
        avgClustering: 0,
        avgPathLength: 0,
        diameter: 0,
        sampledPath: false,
      };
    }

    const nodeIds = preview.nodes.map((n) => String(n.id));
    const nodeSet = new Set(nodeIds);
    const adj = new Map<string, Set<string>>();
    for (const idValue of nodeIds) {
      adj.set(idValue, new Set<string>());
    }
    for (const edge of preview.edges) {
      const s = String(edge.source);
      const t = String(edge.target);
      if (!nodeSet.has(s) || !nodeSet.has(t) || s === t) continue;
      adj.get(s)?.add(t);
      adj.get(t)?.add(s);
    }

    const n = nodeIds.length;
    const m = preview.edges.length;
    const density = n <= 1 ? 0 : (2 * m) / (n * (n - 1));
    const avgDegree = n === 0 ? 0 : (2 * m) / n;

    const visited = new Set<string>();
    const components: string[][] = [];
    for (const start of nodeIds) {
      if (visited.has(start)) continue;
      const queue: string[] = [start];
      visited.add(start);
      const comp: string[] = [];
      while (queue.length > 0) {
        const cur = queue.shift();
        if (!cur) continue;
        comp.push(cur);
        const neighbors = adj.get(cur) ?? new Set<string>();
        for (const nei of neighbors) {
          if (!visited.has(nei)) {
            visited.add(nei);
            queue.push(nei);
          }
        }
      }
      components.push(comp);
    }

    const componentCount = components.length;
    const largest = components.reduce((best, comp) => (comp.length > best.length ? comp : best), [] as string[]);
    const largestComponentRatio = n === 0 ? 0 : largest.length / n;

    let clusteringSum = 0;
    for (const idValue of nodeIds) {
      const neigh = Array.from(adj.get(idValue) ?? []);
      const d = neigh.length;
      if (d < 2) continue;
      let links = 0;
      for (let i = 0; i < d; i += 1) {
        for (let j = i + 1; j < d; j += 1) {
          if (adj.get(neigh[i])?.has(neigh[j])) {
            links += 1;
          }
        }
      }
      clusteringSum += (2 * links) / (d * (d - 1));
    }
    const avgClustering = n === 0 ? 0 : clusteringSum / n;

    let avgPathLength = 0;
    let diameter = 0;
    let sampledPath = false;
    if (largest.length > 1) {
      const maxBfsSources = 200;
      const sources = sampleEvenly(largest, maxBfsSources);
      sampledPath = largest.length > maxBfsSources;
      let pairCount = 0;
      let distSum = 0;

      for (const src of sources) {
        const dist = new Map<string, number>();
        const queue: string[] = [src];
        dist.set(src, 0);
        while (queue.length > 0) {
          const cur = queue.shift();
          if (!cur) continue;
          const curDist = dist.get(cur) ?? 0;
          for (const nei of adj.get(cur) ?? []) {
            if (!dist.has(nei)) {
              dist.set(nei, curDist + 1);
              queue.push(nei);
            }
          }
        }
        let localMax = 0;
        for (const [, value] of dist) {
          if (value > 0) {
            distSum += value;
            pairCount += 1;
            if (value > localMax) localMax = value;
          }
        }
        if (localMax > diameter) diameter = localMax;
      }
      avgPathLength = pairCount === 0 ? 0 : distSum / pairCount;
    }

    return {
      density: to4(density),
      avgDegree: to4(avgDegree),
      componentCount,
      largestComponentRatio: to4(largestComponentRatio),
      avgClustering: to4(avgClustering),
      avgPathLength: to4(avgPathLength),
      diameter: to4(diameter),
      sampledPath,
    };
  }, [preview]);

  const degreeDistOption = useMemo(() => {
    if (!preview) return {};
    const degreeValues = preview.nodes.map((n) => Number(n.degree_centrality ?? 0) * Math.max(preview.node_count - 1, 1));
    if (degreeValues.length === 0) return {};
    const intDegrees = degreeValues.map((v) => Math.max(0, Math.round(v)));
    const maxDegree = Math.max(...intDegrees, 0);
    const binCount = 10;
    const binSize = Math.max(1, Math.ceil((maxDegree + 1) / binCount));
    const counts = new Array<number>(binCount).fill(0);
    for (const d of intDegrees) {
      const idx = Math.min(binCount - 1, Math.floor(d / binSize));
      counts[idx] += 1;
    }
    const labels = counts.map((_, i) => {
      const start = i * binSize;
      const end = (i + 1) * binSize - 1;
      return `${start}-${end}`;
    });
    return {
      tooltip: { trigger: "axis" },
      xAxis: { type: "category", data: labels },
      yAxis: { type: "value" },
      series: [{ type: "bar", data: counts, itemStyle: { color: "#2f6f7e" } }],
    };
  }, [preview]);

  if (datasetQuery.isLoading || previewQuery.isLoading) {
    return <Spin />;
  }

  if (!preview) {
    return <Typography.Text>未获取到图分析数据</Typography.Text>;
  }

  return (
    <div>
      <Card
        className="page-card"
        style={{
          marginBottom: 16,
          background: "linear-gradient(135deg, #f8fff6 0%, #eff8f0 100%)",
          borderColor: "#cfe0d0",
        }}
      >
        <Typography.Title level={3} style={{ marginBottom: 6 }}>
          数据集图数据分析
        </Typography.Title>
        <Typography.Text type="secondary">数据集 ID：{id}</Typography.Text>
        <Row gutter={[12, 12]} style={{ marginTop: 14 }}>
          <Col xs={12} md={6}>
            <Statistic title="节点数" value={preview.node_count} />
          </Col>
          <Col xs={12} md={6}>
            <Statistic title="边数" value={preview.edge_count} />
          </Col>
          <Col xs={12} md={6}>
            <Statistic title={`平均影响力（${diffusion}）`} value={preview.summary[diffusion].avg_influence} precision={4} />
          </Col>
          <Col xs={12} md={6}>
            <Statistic title={`关键节点占比（${diffusion}）`} value={preview.summary[diffusion].positive_ratio} precision={4} />
          </Col>
        </Row>
        <Row style={{ marginTop: 10 }}>
          <Col>
            <Typography.Text style={{ marginRight: 8 }}>扩散维度</Typography.Text>
            <Select
              value={diffusion}
              onChange={(value) => setDiffusion(value)}
              options={[
                { label: "IC", value: "IC" },
                { label: "LT", value: "LT" },
              ]}
              style={{ width: 120 }}
            />
          </Col>
        </Row>
      </Card>

      <Tabs
        defaultActiveKey="overview"
        items={[
          {
            key: "overview",
            label: "网络概览",
            children: (
              <Row gutter={[16, 16]}>
                <Col xs={24} lg={12}>
                  <Card className="page-card" title="结构指标">
                    <Descriptions size="small" column={2} bordered>
                      <Descriptions.Item label="网络密度">{networkSummary.density.toFixed(4)}</Descriptions.Item>
                      <Descriptions.Item label="平均度">{networkSummary.avgDegree.toFixed(4)}</Descriptions.Item>
                      <Descriptions.Item label="连通分量">{networkSummary.componentCount}</Descriptions.Item>
                      <Descriptions.Item label="最大分量占比">{networkSummary.largestComponentRatio.toFixed(4)}</Descriptions.Item>
                      <Descriptions.Item label="平均聚类系数">{networkSummary.avgClustering.toFixed(4)}</Descriptions.Item>
                      <Descriptions.Item label="网络直径(近似)">{networkSummary.diameter.toFixed(4)}</Descriptions.Item>
                      <Descriptions.Item label="平均最短路径" span={2}>
                        {networkSummary.avgPathLength.toFixed(4)}
                        {networkSummary.sampledPath ? "（采样近似）" : ""}
                      </Descriptions.Item>
                    </Descriptions>
                  </Card>
                </Col>
                <Col xs={24} lg={12}>
                  <Card className="page-card" title="度分布直方图">
                    <ReactECharts option={degreeDistOption} style={{ height: 300 }} />
                  </Card>
                </Col>
              </Row>
            ),
          },
          {
            key: "centrality",
            label: "中心性分析",
            children: (
              <Row gutter={[16, 16]}>
                <Col xs={24} lg={14}>
                  <Card className="page-card" title="中心性相关性热力图（Pearson）">
                    <ReactECharts option={corrHeatmapOption} style={{ height: 360 }} />
                  </Card>
                </Col>
                <Col xs={24} lg={10}>
                  <Card className="page-card" title="中心性统计汇总">
                    <Table
                      size="small"
                      rowKey={(row) => row.key}
                      pagination={false}
                      dataSource={metricStats}
                      columns={[
                        { title: "指标", dataIndex: "metric" },
                        { title: "最小值", dataIndex: "min", render: (v: number) => v.toFixed(4) },
                        { title: "均值", dataIndex: "avg", render: (v: number) => v.toFixed(4) },
                        { title: "最大值", dataIndex: "max", render: (v: number) => v.toFixed(4) },
                      ]}
                    />
                  </Card>
                </Col>
              </Row>
            ),
          },
          {
            key: "nodes",
            label: "节点明细",
            children: (
              <Card className="page-card" title="节点级中心性明细">
                <Table
                  rowKey={(row) => row.node_id}
                  dataSource={nodeRows}
                  size="small"
                  scroll={{ x: 1800 }}
                  pagination={{
                    pageSize: 20,
                    showSizeChanger: true,
                    pageSizeOptions: [20, 50, 100],
                    showTotal: (total) => `共 ${total} 条`,
                  }}
                  columns={[
                    { title: "节点", dataIndex: "node_id", sorter: (a, b) => a.node_id - b.node_id },
                    {
                      title: "影响力",
                      dataIndex: "influence",
                      defaultSortOrder: "ascend",
                      sorter: (a, b) => a.influence_rank - b.influence_rank,
                      render: (v: number, row) => `${v.toFixed(4)}（${row.influence_rank}）`,
                    },
                    {
                      title: "度中心性（值/排名）",
                      dataIndex: "degree_centrality",
                      sorter: (a, b) => a.degree_rank - b.degree_rank,
                      render: (v: number, row) => `${v.toFixed(4)}（${row.degree_rank}）`,
                    },
                    {
                      title: "介数中心性（值/排名）",
                      dataIndex: "betweenness_centrality",
                      sorter: (a, b) => a.betweenness_rank - b.betweenness_rank,
                      render: (v: number, row) => `${v.toFixed(4)}（${row.betweenness_rank}）`,
                    },
                    {
                      title: "接近中心性（值/排名）",
                      dataIndex: "closeness_centrality",
                      sorter: (a, b) => a.closeness_rank - b.closeness_rank,
                      render: (v: number, row) => `${v.toFixed(4)}（${row.closeness_rank}）`,
                    },
                    {
                      title: "特征向量中心性（值/排名）",
                      dataIndex: "eigenvector_centrality",
                      sorter: (a, b) => a.eigenvector_rank - b.eigenvector_rank,
                      render: (v: number, row) => `${v.toFixed(4)}（${row.eigenvector_rank}）`,
                    },
                    {
                      title: "K-shell（值/排名）",
                      dataIndex: "kshell",
                      sorter: (a, b) => a.kshell_rank - b.kshell_rank,
                      render: (v: number, row) => `${v.toFixed(4)}（${row.kshell_rank}）`,
                    },
                    { title: "关键节点标签", dataIndex: "label_key" },
                  ]}
                />
              </Card>
            ),
          },
        ]}
      />
    </div>
  );
}

export default DatasetGraphStatsPage;
