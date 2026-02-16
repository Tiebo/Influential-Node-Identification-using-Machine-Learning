from __future__ import annotations

from collections.abc import Iterable

import networkx as nx
import numpy as np

try:
    import ndlib.models.ModelConfig as mc
    import ndlib.models.epidemics as ep

    NDLIB_AVAILABLE = True
except Exception:
    mc = None
    ep = None
    NDLIB_AVAILABLE = False


def _simulate_ic_custom(
    graph: nx.Graph,
    seeds: Iterable[int],
    activity: np.ndarray,
    trust: np.ndarray,
    rng: np.random.Generator,
    max_steps: int,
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


def _simulate_lt_custom(
    graph: nx.Graph,
    seeds: Iterable[int],
    activity: np.ndarray,
    rng: np.random.Generator,
    max_steps: int,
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


def _final_ndlib_activated(iterations: list[dict], include_removed: bool) -> int:
    if not iterations:
        return 0
    counts = iterations[-1].get("node_count", {})
    if not isinstance(counts, dict):
        return 0
    infected = int(counts.get(1, 0))
    if include_removed:
        return infected + int(counts.get(2, 0))
    return infected


def simulate_ic(
    graph: nx.Graph,
    seeds: Iterable[int],
    activity: np.ndarray,
    trust: np.ndarray,
    rng: np.random.Generator,
    max_steps: int = 25,
) -> int:
    if not NDLIB_AVAILABLE:
        return _simulate_ic_custom(graph, seeds, activity, trust, rng, max_steps)

    try:
        seed_nodes = {int(x) for x in seeds}
        directed = nx.DiGraph()
        directed.add_nodes_from(graph.nodes())
        for source, target in graph.edges():
            source = int(source)
            target = int(target)
            directed.add_edge(source, target)
            directed.add_edge(target, source)

        model = ep.IndependentCascadesModel(directed, seed=int(rng.integers(1, 1_000_000_000)))
        config = mc.Configuration()
        config.add_model_initial_configuration("Infected", seed_nodes)
        for source, target in directed.edges():
            prob = float(min(0.05 + 0.45 * activity[source] * trust[source], 0.9))
            config.add_edge_configuration("threshold", (source, target), prob)

        model.set_initial_status(config)
        iterations = model.iteration_bunch(max_steps)
        activated = _final_ndlib_activated(iterations, include_removed=True)
        return activated if activated > 0 else len(seed_nodes)
    except Exception:
        return _simulate_ic_custom(graph, seeds, activity, trust, rng, max_steps)


def simulate_lt(
    graph: nx.Graph,
    seeds: Iterable[int],
    activity: np.ndarray,
    rng: np.random.Generator,
    max_steps: int = 25,
) -> int:
    if not NDLIB_AVAILABLE:
        return _simulate_lt_custom(graph, seeds, activity, rng, max_steps)

    try:
        seed_nodes = {int(x) for x in seeds}
        model = ep.ThresholdModel(graph, seed=int(rng.integers(1, 1_000_000_000)))
        config = mc.Configuration()
        config.add_model_initial_configuration("Infected", seed_nodes)
        for node in graph.nodes():
            config.add_node_configuration("threshold", int(node), float(rng.uniform(0.2, 0.8)))

        model.set_initial_status(config)
        iterations = model.iteration_bunch(max_steps)
        activated = _final_ndlib_activated(iterations, include_removed=False)
        return activated if activated > 0 else len(seed_nodes)
    except Exception:
        return _simulate_lt_custom(graph, seeds, activity, rng, max_steps)
