from __future__ import annotations

import numpy as np

from app.schemas.dataset import GraphType
from app.services.graph_generator import generate_graph_with_attributes


def test_graph_generator_is_reproducible() -> None:
    rng_a = np.random.default_rng(123)
    rng_b = np.random.default_rng(123)

    graph_a = generate_graph_with_attributes(GraphType.BA, 80, rng_a)
    graph_b = generate_graph_with_attributes(GraphType.BA, 80, rng_b)

    assert graph_a.graph.number_of_nodes() == graph_b.graph.number_of_nodes()
    assert graph_a.graph.number_of_edges() == graph_b.graph.number_of_edges()
    assert np.allclose(graph_a.activity, graph_b.activity)
    assert np.allclose(graph_a.trust, graph_b.trust)
