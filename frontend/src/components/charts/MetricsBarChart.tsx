import ReactECharts from "echarts-for-react";

type Props = {
  metrics: Record<string, Record<string, number | null>>;
};

function MetricsBarChart({ metrics }: Props) {
  const models = Object.keys(metrics);
  const ndcg = models.map((m) => metrics[m].ndcg_at_k ?? 0);
  const kendall = models.map((m) => metrics[m].kendall_tau ?? 0);
  const spearman = models.map((m) => metrics[m].spearman ?? 0);
  const pearson = models.map((m) => metrics[m].pearson ?? 0);

  return (
    <div className="chart-card">
      <ReactECharts
        option={{
          title: { text: "模型指标对比" },
          tooltip: { trigger: "axis" },
          legend: { data: ["NDCG@K", "KendallTau", "Spearman", "Pearson"] },
          xAxis: { type: "category", data: models },
          yAxis: { type: "value", min: -1, max: 1 },
          series: [
            { type: "bar", name: "NDCG@K", data: ndcg, itemStyle: { color: "#2d5f88" } },
            { type: "bar", name: "KendallTau", data: kendall, itemStyle: { color: "#3f7d55" } },
            { type: "bar", name: "Spearman", data: spearman, itemStyle: { color: "#76a35f" } },
            { type: "bar", name: "Pearson", data: pearson, itemStyle: { color: "#9f6d3b" } },
          ],
        }}
        style={{ height: 320 }}
      />
    </div>
  );
}

export default MetricsBarChart;
