export const MODEL_LABEL_MAP: Record<string, string> = {
  degree: "度中心性",
  betweenness: "介数中心性",
  closeness: "接近中心性",
  eigenvector: "特征向量中心性",
  kshell: "K-shell",
  xgboost: "XGBoost",
  lightgbm: "LightGBM",
  graphsage: "GraphSAGE",
  gat: "GAT",
};

export function getModelLabel(model: string): string {
  return MODEL_LABEL_MAP[model] ?? model;
}
