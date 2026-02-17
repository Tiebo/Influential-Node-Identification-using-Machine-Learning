import { Link, Route, Routes, useLocation } from "react-router-dom";
import { Layout, Menu, Typography } from "antd";
import {
  DashboardOutlined,
  DatabaseOutlined,
  ExperimentOutlined,
  DeleteOutlined,
} from "@ant-design/icons";
import OverviewPage from "./pages/OverviewPage";
import DatasetCreatePage from "./pages/DatasetCreatePage";
import DatasetDetailPage from "./pages/DatasetDetailPage";
import DatasetGraphStatsPage from "./pages/DatasetGraphStatsPage";
import ExperimentCreatePage from "./pages/ExperimentCreatePage";
import ExperimentDetailPage from "./pages/ExperimentDetailPage";
import DataManagePage from "./pages/DataManagePage";

const { Header, Content, Sider } = Layout;

function App() {
  const location = useLocation();

  return (
    <Layout className="app-shell">
      <Sider className="app-sider" width={250}>
        <div className="brand-wrap">
          <Typography.Title level={4} className="brand-title">
            传播关键节点实验平台
          </Typography.Title>
          <Typography.Text className="brand-subtitle">
            FastAPI + React 可视化系统
          </Typography.Text>
        </div>
        <Menu
          theme="dark"
          mode="inline"
          selectedKeys={[location.pathname]}
          items={[
            {
              key: "/",
              icon: <DashboardOutlined />,
              label: <Link to="/">总览</Link>,
            },
            {
              key: "/datasets/new",
              icon: <DatabaseOutlined />,
              label: <Link to="/datasets/new">创建数据集</Link>,
            },
            {
              key: "/experiments/new",
              icon: <ExperimentOutlined />,
              label: <Link to="/experiments/new">创建实验</Link>,
            },
            {
              key: "/data/manage",
              icon: <DeleteOutlined />,
              label: <Link to="/data/manage">数据管理</Link>,
            },
          ]}
        />
      </Sider>
      <Layout>
        <Header className="app-header">基于机器学习的社交网络传播关键节点识别</Header>
        <Content className="app-content">
          <Routes>
            <Route path="/" element={<OverviewPage />} />
            <Route path="/datasets/new" element={<DatasetCreatePage />} />
            <Route path="/datasets/:id" element={<DatasetDetailPage />} />
            <Route path="/datasets/:id/graph-stats" element={<DatasetGraphStatsPage />} />
            <Route path="/experiments/new" element={<ExperimentCreatePage />} />
            <Route path="/experiments/:id" element={<ExperimentDetailPage />} />
            <Route path="/data/manage" element={<DataManagePage />} />
          </Routes>
        </Content>
      </Layout>
    </Layout>
  );
}

export default App;
