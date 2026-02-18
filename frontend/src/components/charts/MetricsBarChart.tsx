import ReactECharts from "echarts-for-react";
import { getModelLabel } from "../../utils/modelLabels";

type Props = {
  metrics: Record<string, Record<string, number | null>>;
};

function MetricsBarChart({ metrics }: Props) {
  const modelKeys = Object.keys(metrics).sort((a, b) => (metrics[b].ndcg_at_k ?? 0) - (metrics[a].ndcg_at_k ?? 0));
  const xAxisLabels = modelKeys.map(getModelLabel);
  const ndcg = modelKeys.map((m) => metrics[m].ndcg_at_k ?? 0);
  const kendall = modelKeys.map((m) => metrics[m].kendall_tau ?? 0);
  const spearman = modelKeys.map((m) => metrics[m].spearman ?? 0);
  const pearson = modelKeys.map((m) => metrics[m].pearson ?? 0);

  return (
    <div className="chart-card">
      <ReactECharts
        option={{
          title: { text: "模型指标对比" },
          tooltip: { trigger: "axis", axisPointer: { type: "shadow" } },
          legend: { data: ["NDCG@K", "Kendall Tau", "Spearman", "Pearson"] },
          grid: { left: 56, right: 24, top: 60, bottom: 64 },
          xAxis: { type: "category", data: xAxisLabels, axisLabel: { rotate: 20 } },
          yAxis: { type: "value", min: -1, max: 1 },
          series: [
            {
              type: "bar",
              name: "NDCG@K",
              data: ndcg,
              barMaxWidth: 20,
              itemStyle: { color: "#2563eb" },
            },
            {
              type: "bar",
              name: "Kendall Tau",
              data: kendall,
              barMaxWidth: 20,
              itemStyle: { color: "#3b82f6" },
            },
            {
              type: "bar",
              name: "Spearman",
              data: spearman,
              barMaxWidth: 20,
              itemStyle: { color: "#60a5fa" },
            },
            {
              type: "bar",
              name: "Pearson",
              data: pearson,
              barMaxWidth: 20,
              itemStyle: { color: "#9f6d3b" },
            },
          ],
        }}
        style={{ height: 320 }}
      />
    </div>
  );
}

export default MetricsBarChart;
