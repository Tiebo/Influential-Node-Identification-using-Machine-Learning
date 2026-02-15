from __future__ import annotations

from dataclasses import dataclass

import networkx as nx
import numpy as np

from app.schemas.dataset import GraphType


@dataclass(slots=True)
class GeneratedGraph:
    graph: nx.Graph
    activity: np.ndarray
    posting_rate: np.ndarray
    trust: np.ndarray
    interest: np.ndarray


def build_graph(graph_type: GraphType, node_count: int, rng: np.random.Generator) -> nx.Graph:
    if graph_type == GraphType.ER:
        p = min(0.02, max(0.003, 4.0 / node_count))
        return nx.erdos_renyi_graph(n=node_count, p=p, seed=int(rng.integers(1, 1_000_000)))
    if graph_type == GraphType.BA:
        m = max(2, min(8, node_count // 100))
        return nx.barabasi_albert_graph(n=node_count, m=m, seed=int(rng.integers(1, 1_000_000)))

    k = max(4, min(12, (node_count // 80) * 2))
    if k % 2 == 1:
        k += 1
    k = min(k, node_count - 1 if (node_count - 1) % 2 == 0 else node_count - 2)
    return nx.watts_strogatz_graph(n=node_count, k=max(2, k), p=0.12, seed=int(rng.integers(1, 1_000_000)))


def generate_graph_with_attributes(
    graph_type: GraphType,
    node_count: int,
    rng: np.random.Generator,
) -> GeneratedGraph:
    graph = build_graph(graph_type, node_count, rng)

    if graph.number_of_nodes() != node_count:
        graph = nx.convert_node_labels_to_integers(graph, first_label=0)

    if not nx.is_connected(graph):
        largest_nodes = max(nx.connected_components(graph), key=len)
        sub = graph.subgraph(largest_nodes).copy()
        sub = nx.convert_node_labels_to_integers(sub, first_label=0)
        if sub.number_of_nodes() < node_count:
            missing = node_count - sub.number_of_nodes()
            for i in range(missing):
                new_node = sub.number_of_nodes()
                anchor = int(rng.integers(0, sub.number_of_nodes()))
                sub.add_node(new_node)
                sub.add_edge(new_node, anchor)
        graph = nx.convert_node_labels_to_integers(sub, first_label=0)

    activity = rng.beta(2.0, 5.0, size=node_count)
    posting_rate = rng.poisson(3.0, size=node_count).astype(float)
    trust = rng.uniform(0.3, 0.95, size=node_count)
    interest = rng.normal(0.0, 1.0, size=(node_count, 3))

    return GeneratedGraph(
        graph=graph,
        activity=activity,
        posting_rate=posting_rate,
        trust=trust,
        interest=interest,
    )
