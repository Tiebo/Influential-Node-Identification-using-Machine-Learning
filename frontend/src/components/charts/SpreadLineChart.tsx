import ReactECharts from "echarts-for-react";
import { getModelLabel } from "../../utils/modelLabels";

type Props = {
  spread: Record<string, Record<string, number>>;
};

function SpreadLineChart({ spread }: Props) {
  const modelKeys = Object.keys(spread).sort((a, b) => (spread[b].coverage ?? 0) - (spread[a].coverage ?? 0));
  const xAxisLabels = modelKeys.map(getModelLabel);
  const coverage = modelKeys.map((m) => spread[m].coverage ?? 0);
  const avgSpread = modelKeys.map((m) => spread[m].avg_spread ?? 0);

  return (
    <div className="chart-card">
      <ReactECharts
        option={{
          title: { text: "传播收益对比" },
          tooltip: { trigger: "axis", axisPointer: { type: "shadow" } },
          legend: { data: ["覆盖率", "平均传播规模"] },
          grid: { left: 56, right: 56, top: 60, bottom: 64 },
          xAxis: { type: "category", data: xAxisLabels, axisLabel: { rotate: 20 } },
          yAxis: [
            { type: "value", name: "覆盖率", min: 0, max: 1 },
            { type: "value", name: "传播规模" },
          ],
          series: [
            {
              type: "bar",
              name: "覆盖率",
              data: coverage,
              barMaxWidth: 26,
              label: { show: true, position: "top", formatter: ({ value }: { value: number }) => value.toFixed(2) },
              itemStyle: { color: "#2f6f4f" },
            },
            {
              type: "bar",
              name: "平均传播规模",
              yAxisIndex: 1,
              data: avgSpread,
              barMaxWidth: 26,
              label: { show: true, position: "top" },
              itemStyle: { color: "#8a5a35" },
            },
          ],
        }}
        style={{ height: 320 }}
      />
    </div>
  );
}

export default SpreadLineChart;
