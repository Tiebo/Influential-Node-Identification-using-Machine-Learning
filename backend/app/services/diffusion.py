from __future__ import annotations

from collections.abc import Iterable

import networkx as nx
import numpy as np


def simulate_ic(
    graph: nx.Graph,
    seeds: Iterable[int],
    activity: np.ndarray,
    trust: np.ndarray,
    rng: np.random.Generator,
    max_steps: int = 25,
) -> int:
    active = set(int(x) for x in seeds)
    frontier = list(active)
    steps = 0

    while frontier and steps < max_steps:
        next_frontier: list[int] = []
        for source in frontier:
            for target in graph.neighbors(source):
                if target in active:
                    continue
                prob = float(min(0.05 + 0.45 * activity[source] * trust[source], 0.9))
                if rng.random() < prob:
                    active.add(target)
                    next_frontier.append(target)
        frontier = next_frontier
        steps += 1

    return len(active)


def simulate_lt(
    graph: nx.Graph,
    seeds: Iterable[int],
    activity: np.ndarray,
    rng: np.random.Generator,
    max_steps: int = 25,
) -> int:
    active = set(int(x) for x in seeds)
    threshold = rng.uniform(0.2, 0.8, size=graph.number_of_nodes())
    steps = 0

    while steps < max_steps:
        changed = False
        for node in graph.nodes:
            if node in active:
                continue
            neighbors = list(graph.neighbors(node))
            if not neighbors:
                continue
            active_neighbors = [n for n in neighbors if n in active]
            if not active_neighbors:
                continue
            influence = float(np.mean(activity[active_neighbors]))
            if influence >= threshold[node]:
                active.add(node)
                changed = True
        if not changed:
            break
        steps += 1

    return len(active)
