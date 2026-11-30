import { Navigate, Route, Routes } from 'react-router-dom';
import { Spin } from '@arco-design/web-react';
import { useApp } from './context/AppContext';
import type { Role } from './types';
import AppShell from './layouts/AppShell';
import Dashboard from './pages/Dashboard';
import LedgerList from './pages/LedgerList';
import LedgerForm from './pages/LedgerForm';
import LedgerDetail from './pages/LedgerDetail';
import ApprovalInbox from './pages/ApprovalInbox';
import Admin from './pages/Admin';
import Forbidden from './pages/Forbidden';

function RequireRole({
  roles,
  children,
}: {
  roles: Role[];
  children: React.ReactNode;
}) {
  const { me } = useApp();
  if (!me) return null;
  if (!roles.some((role) => me.roles.includes(role))) {
    return <Navigate to="/403" replace />;
  }
  return <>{children}</>;
}

export default function App() {
  const { me, loading, error } = useApp();

  if (loading) {
    return (
      <div className="fullscreen-center">
        <Spin size={32} tip="正在加载台账系统..." />
      </div>
    );
  }

  if (error || !me) {
    return <Forbidden error={error} />;
  }

  return (
    <Routes>
      <Route element={<AppShell />}>
        <Route index element={<Dashboard />} />
        <Route path="/ledgers" element={<LedgerList />} />
        <Route path="/ledgers/new" element={<LedgerForm />} />
        <Route path="/ledgers/:id" element={<LedgerDetail />} />
        <Route path="/ledgers/:id/edit" element={<LedgerForm />} />
        <Route
          path="/approvals"
          element={
            <RequireRole roles={['approver', 'admin']}>
              <ApprovalInbox />
            </RequireRole>
          }
        />
        <Route
          path="/admin"
          element={
            <RequireRole roles={['admin']}>
              <Admin />
            </RequireRole>
          }
        />
        <Route path="/403" element={<Forbidden />} />
        <Route path="*" element={<Navigate to="/" replace />} />
      </Route>
    </Routes>
  );
}
