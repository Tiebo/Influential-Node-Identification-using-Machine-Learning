import ReactECharts from "echarts-for-react";

type Props = {
  metrics: Record<string, Record<string, number | null>>;
};

function TopKChart({ metrics }: Props) {
  const models = Object.keys(metrics);
  const ndcgAtK = models.map((m) => metrics[m].ndcg_at_k ?? 0);
  const jaccardAtK = models.map((m) => metrics[m].jaccard_at_k ?? 0);
  const rboAtK = models.map((m) => metrics[m].rbo_at_k ?? 0);

  return (
    <div className="chart-card">
      <ReactECharts
        option={{
          title: { text: "Top-K 命中对比" },
          tooltip: { trigger: "axis" },
          legend: { data: ["NDCG@K", "Jaccard@K", "RBO@K"] },
          xAxis: { type: "category", data: models },
          yAxis: { type: "value", min: 0, max: 1 },
          series: [
            {
              type: "bar",
              name: "NDCG@K",
              data: ndcgAtK,
              itemStyle: { color: "#265c42" },
            },
            {
              type: "bar",
              name: "Jaccard@K",
              data: jaccardAtK,
              itemStyle: { color: "#5579a6" },
            },
            {
              type: "bar",
              name: "RBO@K",
              data: rboAtK,
              itemStyle: { color: "#8d6bb2" },
            },
          ],
        }}
        style={{ height: 320 }}
      />
    </div>
  );
}

export default TopKChart;
