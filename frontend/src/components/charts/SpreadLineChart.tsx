import ReactECharts from "echarts-for-react";

type Props = {
  spread: Record<string, Record<string, number>>;
};

function SpreadLineChart({ spread }: Props) {
  const models = Object.keys(spread);
  const coverage = models.map((m) => spread[m].coverage ?? 0);
  const avgSpread = models.map((m) => spread[m].avg_spread ?? 0);

  return (
    <div className="chart-card">
      <ReactECharts
        option={{
          title: { text: "传播收益对比" },
          tooltip: { trigger: "axis" },
          legend: { data: ["覆盖率", "平均传播规模"] },
          xAxis: { type: "category", data: models },
          yAxis: [
            { type: "value", name: "覆盖率", min: 0, max: 1 },
            { type: "value", name: "传播规模" },
          ],
          series: [
            {
              type: "line",
              name: "覆盖率",
              data: coverage,
              smooth: true,
              itemStyle: { color: "#3f7d55" },
            },
            {
              type: "line",
              name: "平均传播规模",
              yAxisIndex: 1,
              data: avgSpread,
              smooth: true,
              itemStyle: { color: "#9f5d3b" },
            },
          ],
        }}
        style={{ height: 320 }}
      />
    </div>
  );
}

export default SpreadLineChart;
