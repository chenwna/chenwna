import React, { useState, useEffect, useCallback } from 'react';
import {
  LayoutDashboard,
  FileSpreadsheet,
  PlusSquare,
  CheckSquare,
  Settings,
  ShieldAlert,
  UserCheck,
  CheckCircle2,
  AlertCircle,
  BookOpen,
} from 'lucide-react';
import {
  apiRequest,
  getSelectedOpenId,
  setSelectedOpenId,
  tryFeishuSilentLogin,
  syncFeishuNavTitle,
  isInFeishuClient,
  ROLE_META,
} from './lib/api';
import DashboardPage from './pages/DashboardPage';
import LedgerListPage from './pages/LedgerListPage';
import LedgerFormPage from './pages/LedgerFormPage';
import LedgerDetailPage from './pages/LedgerDetailPage';
import ApprovalCenterPage from './pages/ApprovalCenterPage';
import AdminSettingsPage from './pages/AdminSettingsPage';

export default function App() {
  const [activeTab, setActiveTab] = useState('dashboard'); // dashboard | list | form | detail | approvals | admin
  const [previousTab, setPreviousTab] = useState('list');
  const [listInitialFilters, setListInitialFilters] = useState({});
  const [selectedLedgerId, setSelectedLedgerId] = useState('');
  const [editingRecord, setEditingRecord] = useState(null);

  const [demoAccounts, setDemoAccounts] = useState([]);
  const [currentUser, setCurrentUser] = useState(null);
  const [unauthorizedError, setUnauthorizedError] = useState('');
  const [categories, setCategories] = useState([]);
  const [orgMembers, setOrgMembers] = useState([]);
  const [dashboardStats, setDashboardStats] = useState(null);
  const [booting, setBooting] = useState(true);

  const [toasts, setToasts] = useState([]);

  const showToast = useCallback((message, type = 'success') => {
    const id = `${Date.now()}_${Math.random()}`;
    setToasts((prev) => [...prev, { id, message, type }]);
    setTimeout(() => {
      setToasts((prev) => prev.filter((t) => t.id !== id));
    }, 3600);
  }, []);

  const loadBootstrap = useCallback(async () => {
    setBooting(true);
    setUnauthorizedError('');
    try {
      const demoRes = await fetch('/api/auth/demo-accounts').then((r) => r.json());
      const accounts = demoRes?.data?.accounts || [];
      setDemoAccounts(accounts);

      if (!getSelectedOpenId() && demoRes?.data?.app_id) {
        await tryFeishuSilentLogin(demoRes.data.app_id);
      }

      const meRes = await apiRequest('/auth/me');
      setCurrentUser(meRes.data.user);
      setCategories(meRes.data.categories || []);
      setOrgMembers(meRes.data.org_members || []);

      const statsRes = await apiRequest('/dashboard/stats');
      setDashboardStats(statsRes.data);

      // 支持飞书卡片消息深链直达台账详情 (?ledgerId=xxx)
      const urlParams = new URLSearchParams(window.location.search);
      const deepLedgerId = urlParams.get('ledgerId');
      if (deepLedgerId) {
        setSelectedLedgerId(deepLedgerId);
        setActiveTab('detail');
      }
    } catch (err) {
      if (err.status === 403) {
        setCurrentUser(err.payload?.user || { name: '未授权账号', role: 'unauthorized' });
        setUnauthorizedError(err.message);
      } else {
        showToast(err.message, 'error');
      }
    } finally {
      setBooting(false);
    }
  }, [showToast]);

  useEffect(() => {
    loadBootstrap();
  }, [loadBootstrap]);

  const refreshDashboard = useCallback(async () => {
    try {
      const [meRes, statsRes] = await Promise.all([
        apiRequest('/auth/me'),
        apiRequest('/dashboard/stats'),
      ]);
      setCategories(meRes.data.categories || []);
      setOrgMembers(meRes.data.org_members || []);
      setDashboardStats(statsRes.data);
    } catch {
      // ignore silent refresh errors
    }
  }, []);

  const handleNavigate = (tab, filters = {}) => {
    setListInitialFilters(filters);
    if (tab === 'form') {
      setEditingRecord(null);
    }
    setActiveTab(tab);

    const navTitles = {
      dashboard: '数据看板',
      list: '台账列表',
      form: '台账录入',
      detail: '台账详情',
      approvals: '待我审批',
      admin: '系统管理',
    };
    syncFeishuNavTitle(navTitles[tab] || '飞书台账通');
  };

  const handleOpenDetail = (id) => {
    setPreviousTab(activeTab === 'detail' ? 'list' : activeTab);
    setSelectedLedgerId(id);
    setActiveTab('detail');
    syncFeishuNavTitle('台账详情');
  };

  const handleEditRecord = (record) => {
    setPreviousTab(activeTab);
    setEditingRecord(record);
    setActiveTab('form');
    syncFeishuNavTitle('编辑台账');
  };

  const handleSwitchIdentity = (openId) => {
    setSelectedOpenId(openId);
    setActiveTab('dashboard');
    loadBootstrap();
  };

  const navItems = [
    { key: 'dashboard', label: '数据看板', icon: LayoutDashboard, show: true },
    { key: 'list', label: '台账列表', icon: FileSpreadsheet, show: true },
    { key: 'form', label: '新增台账', icon: PlusSquare, show: true },
    {
      key: 'approvals',
      label: '审批中心',
      icon: CheckSquare,
      badge: dashboardStats?.pending_approval_count || 0,
      show: currentUser && ['admin', 'approver'].includes(currentUser.role),
    },
    {
      key: 'admin',
      label: '系统管理',
      icon: Settings,
      show: currentUser && currentUser.role === 'admin',
    },
  ].filter((item) => item.show);

  return (
    <div className="min-h-screen flex flex-col bg-[#F5F6F7]">
      {/* 全局 Toast 提示区 */}
      <div className="fixed top-4 right-4 z-50 space-y-2 max-w-sm">
        {toasts.map((t) => (
          <div
            key={t.id}
            className={`flex items-center gap-2 px-4 py-3 rounded-xl shadow-lg border text-sm font-medium transition-all ${
              t.type === 'error'
                ? 'bg-[#FFECE8] border-[#FDCDC5] text-[#F53F3F]'
                : 'bg-white border-[#DEE0E3] text-[#1F2329]'
            }`}
          >
            {t.type === 'error' ? (
              <AlertCircle className="w-4 h-4 text-[#F53F3F] shrink-0" />
            ) : (
              <CheckCircle2 className="w-4 h-4 text-[#00B42A] shrink-0" />
            )}
            <span>{t.message}</span>
          </div>
        ))}
      </div>

      {/* 飞书工作台风格顶部栏 */}
      <header className="h-14 bg-white border-b border-[#DEE0E3] px-4 lg:px-6 flex items-center justify-between sticky top-0 z-30">
        <div className="flex items-center gap-3">
          <div className="w-8 h-8 rounded-lg bg-[#3370FF] flex items-center justify-center text-white shadow-sm">
            <BookOpen className="w-4 h-4" />
          </div>
          <div>
            <div className="flex items-center gap-2">
              <span className="font-bold text-[#1F2329] text-base tracking-tight">飞书台账通</span>
              <span className="hidden sm:inline-block text-[11px] px-2 py-0.5 rounded bg-[#E8F3FF] text-[#3370FF] font-medium">
                {isInFeishuClient() ? '飞书工作台容器已连接' : '飞书工作台插件规范'}
              </span>
            </div>
          </div>
        </div>

        {/* 右侧：当前飞书员工身份 + 角色切换器（方便即时验收四类角色权限） */}
        <div className="flex items-center gap-3">
          {currentUser && (
            <div className="hidden md:flex items-center gap-2 text-xs text-[#646A73]">
              <span className="font-medium text-[#1F2329]">{currentUser.name}</span>
              {currentUser.department_name && <span>· {currentUser.department_name}</span>}
              <span
                className={`px-2 py-0.5 rounded border ${
                  ROLE_META[currentUser.role]?.badge || 'bg-gray-100 text-gray-600'
                }`}
              >
                {ROLE_META[currentUser.role]?.label || currentUser.role}
              </span>
            </div>
          )}

          {demoAccounts.length > 0 && (
            <div className="flex items-center gap-1.5 bg-[#F5F6F7] px-2.5 py-1 rounded-lg border border-[#DEE0E3]">
              <UserCheck className="w-3.5 h-3.5 text-[#3370FF]" />
              <span className="text-xs text-[#646A73] hidden sm:inline">飞书身份视角：</span>
              <select
                value={getSelectedOpenId() || currentUser?.open_id || ''}
                onChange={(e) => handleSwitchIdentity(e.target.value)}
                className="text-xs bg-transparent text-[#1F2329] font-medium focus:outline-none cursor-pointer"
              >
                {demoAccounts.map((acc) => (
                  <option key={acc.open_id} value={acc.open_id}>
                    {acc.name} [{ROLE_META[acc.role]?.label || acc.role}]
                  </option>
                ))}
              </select>
            </div>
          )}
        </div>
      </header>

      {/* 未授权用户拦截视图 */}
      {unauthorizedError ? (
        <main className="flex-1 flex items-center justify-center p-6">
          <div className="max-w-md w-full bg-white rounded-2xl border border-[#DEE0E3] p-8 text-center space-y-4 shadow-sm">
            <div className="w-14 h-14 rounded-full bg-[#FFECE8] text-[#F53F3F] flex items-center justify-center mx-auto">
              <ShieldAlert className="w-7 h-7" />
            </div>
            <h2 className="text-lg font-bold text-[#1F2329]">访问受限（403 未授权用户）</h2>
            <p className="text-sm text-[#646A73] leading-relaxed">{unauthorizedError}</p>
            <div className="text-xs text-[#8F959E] bg-[#F5F6F7] rounded-lg p-3">
              当前飞书身份：{currentUser?.name}（{currentUser?.open_id}）
              <br />
              您可在右上角「飞书身份视角」切换回管理员、审批人或普通成员继续体验。
            </div>
          </div>
        </main>
      ) : booting || !currentUser ? (
        <main className="flex-1 flex items-center justify-center text-sm text-[#8F959E]">
          正在同步飞书身份与台账工作台...
        </main>
      ) : (
        <div className="flex-1 flex flex-col lg:flex-row">
          {/* 左侧导航栏（桌面端侧栏 / 移动端顶部横滑 Tab） */}
          <aside className="lg:w-56 bg-white border-b lg:border-b-0 lg:border-r border-[#DEE0E3] shrink-0">
            <nav className="p-2 lg:p-3 flex lg:flex-col gap-1 overflow-x-auto">
              {navItems.map((item) => {
                const Icon = item.icon;
                const active =
                  activeTab === item.key || (activeTab === 'detail' && item.key === 'list');
                return (
                  <button
                    key={item.key}
                    onClick={() => handleNavigate(item.key)}
                    className={`flex items-center justify-between gap-2 px-3.5 py-2.5 rounded-lg text-sm font-medium whitespace-nowrap transition ${
                      active
                        ? 'bg-[#E8F3FF] text-[#3370FF]'
                        : 'text-[#646A73] hover:bg-[#F5F6F7] hover:text-[#1F2329]'
                    }`}
                  >
                    <span className="inline-flex items-center gap-2.5">
                      <Icon className="w-4 h-4 shrink-0" />
                      <span>{item.label}</span>
                    </span>
                    {item.badge > 0 && (
                      <span className="px-1.5 py-0.5 text-[11px] rounded-full bg-[#FF7D00] text-white font-semibold">
                        {item.badge}
                      </span>
                    )}
                  </button>
                );
              })}
            </nav>
          </aside>

          {/* 主工作区 */}
          <main className="flex-1 p-4 lg:p-6 overflow-y-auto">
            {activeTab === 'dashboard' && (
              <DashboardPage
                stats={dashboardStats}
                loading={!dashboardStats}
                user={currentUser}
                onNavigate={handleNavigate}
                onOpenDetail={handleOpenDetail}
                onQuickCreate={() => handleNavigate('form')}
              />
            )}

            {activeTab === 'list' && (
              <LedgerListPage
                user={currentUser}
                categories={categories}
                orgMembers={orgMembers}
                initialFilters={listInitialFilters}
                onOpenDetail={handleOpenDetail}
                onEditRecord={handleEditRecord}
                onCreateNew={() => handleNavigate('form')}
                onToast={showToast}
                onDataChanged={refreshDashboard}
              />
            )}

            {activeTab === 'form' && (
              <LedgerFormPage
                user={currentUser}
                categories={categories}
                orgMembers={orgMembers}
                editingRecord={editingRecord}
                onSaved={(savedRecord) => {
                  refreshDashboard();
                  if (savedRecord?.id) {
                    setSelectedLedgerId(savedRecord.id);
                    setActiveTab('detail');
                  } else {
                    setActiveTab('list');
                  }
                }}
                onCancel={() => setActiveTab(previousTab || 'list')}
                onToast={showToast}
              />
            )}

            {activeTab === 'detail' && (
              <LedgerDetailPage
                ledgerId={selectedLedgerId}
                onBack={() => setActiveTab(previousTab || 'list')}
                onEditRecord={handleEditRecord}
                onToast={showToast}
                onDataChanged={refreshDashboard}
              />
            )}

            {activeTab === 'approvals' && (
              <ApprovalCenterPage
                user={currentUser}
                onOpenDetail={handleOpenDetail}
                onToast={showToast}
                onDataChanged={refreshDashboard}
              />
            )}

            {activeTab === 'admin' && (
              <AdminSettingsPage
                onToast={showToast}
                onConfigChanged={refreshDashboard}
              />
            )}
          </main>
        </div>
      )}
    </div>
  );
}
