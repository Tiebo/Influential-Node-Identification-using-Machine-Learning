from __future__ import annotations

import numpy as np


def run_gnn_model(
    features: np.ndarray,
    edge_index: np.ndarray,
    y_train: np.ndarray,
    train_mask: np.ndarray,
    task_type: str,
    seed: int,
    model_name: str = "graphsage",
) -> np.ndarray:
    try:
        import torch
        import torch.nn.functional as F
        from torch import nn
        from torch_geometric.data import Data
        from torch_geometric.nn import GATConv
        from torch_geometric.nn import SAGEConv
    except Exception as exc:  # pragma: no cover - dependency availability
        raise RuntimeError("gnn dependencies not available") from exc

    torch.manual_seed(seed)

    x = torch.tensor(features, dtype=torch.float32)
    edges = torch.tensor(edge_index, dtype=torch.long)
    y_train_tensor = torch.tensor(y_train, dtype=torch.float32)
    train_mask_tensor = torch.tensor(train_mask, dtype=torch.bool)

    class Model(nn.Module):
        def __init__(self, in_channels: int, out_channels: int) -> None:
            super().__init__()
            if model_name == "gat":
                self.conv1 = GATConv(in_channels, 32, heads=2, dropout=0.15)
                self.conv2 = GATConv(64, out_channels, heads=1, concat=False, dropout=0.15)
            else:
                self.conv1 = SAGEConv(in_channels, 64)
                self.conv2 = SAGEConv(64, out_channels)

        def forward(self, data: Data) -> torch.Tensor:
            h = self.conv1(data.x, data.edge_index)
            h = F.relu(h)
            out = self.conv2(h, data.edge_index)
            return out

    out_channels = 1
    model = Model(features.shape[1], out_channels)
    optimizer = torch.optim.Adam(model.parameters(), lr=0.01, weight_decay=1e-4)

    data = Data(x=x, edge_index=edges)

    for _ in range(45):
        optimizer.zero_grad()
        logits = model(data).squeeze(-1)
        if task_type == "classification":
            loss = F.binary_cross_entropy_with_logits(logits[train_mask_tensor], y_train_tensor[train_mask_tensor])
        else:
            loss = F.mse_loss(logits[train_mask_tensor], y_train_tensor[train_mask_tensor])
        loss.backward()
        optimizer.step()

    model.eval()
    with torch.no_grad():
        logits = model(data).squeeze(-1).cpu().numpy()

    if task_type == "classification":
        probs = 1.0 / (1.0 + np.exp(-logits))
        return probs.astype(float)

    return logits.astype(float)


def run_graphsage(
    features: np.ndarray,
    edge_index: np.ndarray,
    y_train: np.ndarray,
    train_mask: np.ndarray,
    task_type: str,
    seed: int,
) -> np.ndarray:
    return run_gnn_model(
        features=features,
        edge_index=edge_index,
        y_train=y_train,
        train_mask=train_mask,
        task_type=task_type,
        seed=seed,
        model_name="graphsage",
    )
