import { QueryClient, QueryClientProvider } from "@tanstack/react-query";
import { render, screen } from "@testing-library/react";
import { BrowserRouter } from "react-router-dom";
import App from "./App";

describe("App shell", () => {
  it("renders main navigation", () => {
    const client = new QueryClient();
    render(
      <QueryClientProvider client={client}>
        <BrowserRouter>
          <App />
        </BrowserRouter>
      </QueryClientProvider>,
    );

    expect(screen.getByText("传播关键节点实验平台")).toBeInTheDocument();
    expect(screen.getByText("总览")).toBeInTheDocument();
    expect(screen.getByText("创建数据集")).toBeInTheDocument();
  });
});
