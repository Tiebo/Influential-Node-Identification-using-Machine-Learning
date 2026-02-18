import ReactECharts from "echarts-for-react";
import { getModelLabel } from "../../utils/modelLabels";

type Props = {
  metrics: Record<string, Record<string, number | null>>;
};

function TopKChart({ metrics }: Props) {
  const modelKeys = Object.keys(metrics).sort((a, b) => (metrics[b].jaccard_at_k ?? 0) - (metrics[a].jaccard_at_k ?? 0));
  const xAxisLabels = modelKeys.map(getModelLabel);
  const jaccardAtK = modelKeys.map((m) => metrics[m].jaccard_at_k ?? 0);
  const rboAtK = modelKeys.map((m) => metrics[m].rbo_at_k ?? 0);

  return (
    <div className="chart-card">
      <ReactECharts
        option={{
          title: { text: "Top-K 命中对比" },
          tooltip: { trigger: "axis", axisPointer: { type: "shadow" } },
          legend: { data: ["Jaccard@K", "RBO@K"] },
          grid: { left: 56, right: 24, top: 60, bottom: 64 },
          xAxis: { type: "category", data: xAxisLabels, axisLabel: { rotate: 20 } },
          yAxis: { type: "value", min: 0, max: 1 },
          series: [
            {
              type: "bar",
              name: "Jaccard@K",
              data: jaccardAtK,
              barMaxWidth: 24,
              label: { show: true, position: "top", formatter: ({ value }: { value: number }) => value.toFixed(2) },
              itemStyle: { color: "#3f7d55" },
            },
            {
              type: "bar",
              name: "RBO@K",
              data: rboAtK,
              barMaxWidth: 24,
              label: { show: true, position: "top", formatter: ({ value }: { value: number }) => value.toFixed(2) },
              itemStyle: { color: "#9f6d3b" },
            },
          ],
        }}
        style={{ height: 320 }}
      />
    </div>
  );
}

export default TopKChart;
