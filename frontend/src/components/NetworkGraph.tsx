import { useEffect, useMemo, useRef } from "react";
import Graph from "graphology";
import forceAtlas2 from "graphology-layout-forceatlas2";
import Sigma from "sigma";
import type { GraphView } from "../api/types";

type Props = {
  graph: GraphView;
};

function scoreColor(score: number): string {
  if (score > 0.8) return "#154734";
  if (score > 0.6) return "#2e6f4f";
  if (score > 0.4) return "#4c8f66";
  return "#9ac7ad";
}

function buildGraphData(input: GraphView): Graph {
  const g = new Graph({ type: "undirected", multi: false });
  const nodeCount = input.nodes.length;
  const labelVisible = nodeCount <= 220;

  const scores = input.nodes.map((node) => Number(input.node_score_map[node.id] ?? 0));
  const minScore = scores.length ? Math.min(...scores) : 0;
  const maxScore = scores.length ? Math.max(...scores) : 1;
  const range = Math.max(maxScore - minScore, 1e-6);

  for (let i = 0; i < input.nodes.length; i += 1) {
    const node = input.nodes[i];
    const randX = Math.random() * 2 - 1;
    const randY = Math.random() * 2 - 1;
    const score = Number(input.node_score_map[node.id] ?? 0);
    const normalized = (score - minScore) / range;
    g.addNode(node.id, {
      x: randX,
      y: randY,
      size: 2 + normalized * 7,
      label: labelVisible ? node.label : "",
      color: scoreColor(score),
      score,
    });
  }

  for (const edge of input.edges) {
    if (!g.hasNode(edge.source) || !g.hasNode(edge.target)) continue;
    if (edge.source === edge.target) continue;
    if (g.hasEdge(edge.id) || g.hasEdge(edge.source, edge.target)) continue;
    g.addUndirectedEdgeWithKey(edge.id, edge.source, edge.target, { size: nodeCount > 1200 ? 0.25 : 0.6 });
  }

  if (g.order > 1) {
    const iterations = g.order > 1500 ? 120 : 220;
    forceAtlas2.assign(g, {
      iterations,
      settings: {
        gravity: 1,
        scalingRatio: g.order > 1500 ? 8 : 12,
        strongGravityMode: false,
        slowDown: g.order > 1500 ? 8 : 4,
      },
    });
  }

  return g;
}

function NetworkGraph({ graph }: Props) {
  const containerRef = useRef<HTMLDivElement | null>(null);
  const rendererRef = useRef<Sigma | null>(null);
  const graphData = useMemo(() => buildGraphData(graph), [graph]);

  useEffect(() => {
    const container = containerRef.current;
    if (!container) return;

    if (rendererRef.current) {
      rendererRef.current.kill();
      rendererRef.current = null;
    }

    const nodeCount = graphData.order;
    const renderer = new Sigma(graphData, container, {
      allowInvalidContainer: false,
      renderLabels: nodeCount <= 220,
      labelRenderedSizeThreshold: 10,
      labelDensity: 0.05,
      defaultEdgeColor: "#a9b7ad",
      defaultEdgeType: "line",
      defaultNodeType: "circle",
      minCameraRatio: 0.08,
      maxCameraRatio: 4,
      zIndex: true,
    });

    renderer.getCamera().setState({ ratio: nodeCount > 1500 ? 1.7 : 1.25 });
    rendererRef.current = renderer;

    return () => {
      renderer.kill();
      rendererRef.current = null;
    };
  }, [graphData]);

  return (
    <div className="chart-card">
      <div ref={containerRef} style={{ width: "100%", height: "520px", borderRadius: 8 }} />
    </div>
  );
}

export default NetworkGraph;
