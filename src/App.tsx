import React from 'react';
import { Layout } from './components/Layout';
import { AppProvider, useApp } from './store/AppContext';
import { SkillsPage } from './pages/SkillsPage';

const DataImportsPage = React.lazy(() => import('./pages/DataImportsPage').then(m => ({ default: m.DataImportsPage })));
const DataInspectPage = React.lazy(() => import('./pages/DataInspectPage').then(m => ({ default: m.DataInspectPage })));
const RunDetailPage = React.lazy(() => import('./pages/RunDetailPage').then(m => ({ default: m.RunDetailPage })));
const RunsPage = React.lazy(() => import('./pages/RunsPage').then(m => ({ default: m.RunsPage })));
const SkillDetailPage = React.lazy(() => import('./pages/SkillDetailPage').then(m => ({ default: m.SkillDetailPage })));
const TargetsEnvPage = React.lazy(() => import('./pages/TargetsEnvPage').then(m => ({ default: m.TargetsEnvPage })));
const WorkbenchPage = React.lazy(() => import('./pages/WorkbenchPage').then(m => ({ default: m.WorkbenchPage })));

const RouterView: React.FC = () => {
  const { route } = useApp();

  switch (route.page) {
    case 'skills':
      return <SkillsPage />;
    case 'skill_detail':
      return <SkillDetailPage key={route.skillId + '/' + route.revisionId} />;
    case 'data':
      return <DataImportsPage />;
    case 'data_inspect':
      return <DataInspectPage />;
    case 'targets':
      return <TargetsEnvPage />;
    case 'workbench':
      return <WorkbenchPage />;
    case 'runs':
      return <RunsPage />;
    case 'run_detail':
      return <RunDetailPage />;
    default:
      return <SkillsPage />;
  }
};

export const App: React.FC = () => {
  return (
    <AppProvider>
      <Layout>
        <React.Suspense fallback={<p role="status">正在加载页面…</p>}>
          <RouterView />
        </React.Suspense>
      </Layout>
    </AppProvider>
  );
};

export default App;
