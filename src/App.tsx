import React from 'react';
import { Layout } from './components/Layout';
import { DataImportsPage } from './pages/DataImportsPage';
import { DataInspectPage } from './pages/DataInspectPage';
import { RunDetailPage } from './pages/RunDetailPage';
import { RunsPage } from './pages/RunsPage';
import { SkillDetailPage } from './pages/SkillDetailPage';
import { SkillsPage } from './pages/SkillsPage';
import { TargetsEnvPage } from './pages/TargetsEnvPage';
import { WorkbenchPage } from './pages/WorkbenchPage';
import { AppProvider, useApp } from './store/AppContext';

const RouterView: React.FC = () => {
  const { route } = useApp();

  switch (route.page) {
    case 'skills':
      return <SkillsPage />;
    case 'skill_detail':
      return <SkillDetailPage />;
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
        <RouterView />
      </Layout>
    </AppProvider>
  );
};

export default App;
