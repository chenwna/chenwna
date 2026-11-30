import { NavLink, Outlet, useLocation } from 'react-router-dom';
import { Avatar, Tag } from '@arco-design/web-react';
import {
  IconCheckCircle,
  IconFile,
  IconHome,
  IconSettings,
} from '@arco-design/web-react/icon';
import { useApp } from '../context/AppContext';
import UserSwitcher from '../components/UserSwitcher';

const NAV_ITEMS = [
  { to: '/', label: '数据看板', icon: <IconHome />, roles: ['admin', 'approver', 'member'] },
  { to: '/ledgers', label: '台账管理', icon: <IconFile />, roles: ['admin', 'approver', 'member'] },
  { to: '/approvals', label: '审批中心', icon: <IconCheckCircle />, roles: ['admin', 'approver'] },
  { to: '/admin', label: '系统管理', icon: <IconSettings />, roles: ['admin'] },
] as const;

const ROLE_LABEL: Record<string, string> = {
  admin: '管理员',
  approver: '审批人',
  member: '成员',
};

function pageTitle(pathname: string): string {
  if (pathname === '/') return '数据看板';
  if (pathname === '/ledgers') return '台账管理';
  if (pathname === '/ledgers/new') return '新增台账';
  if (pathname === '/approvals') return '审批中心';
  if (pathname === '/admin') return '系统管理';
  if (pathname.endsWith('/edit')) return '编辑台账';
  if (pathname.startsWith('/ledgers/')) return '台账详情';
  return '台账中心';
}

export default function AppShell() {
  const { me } = useApp();
  const location = useLocation();
  if (!me) return null;

  const visibleNav = NAV_ITEMS.filter((item) =>
    item.roles.some((role) => me.roles.includes(role as any)),
  );

  return (
    <div className="app-shell">
      <aside className="sidebar">
        <div className="brand">
          <div className="brand-mark">台</div>
          <div>
            <div className="brand-title">台账中心</div>
            <div className="brand-subtitle">Ledger Hub</div>
          </div>
        </div>

        <nav className="nav">
          {visibleNav.map((item) => (
            <NavLink
              key={item.to}
              to={item.to}
              end={item.to === '/'}
              className={({ isActive }) =>
                `nav-item${isActive ? ' active' : ''}`
              }
            >
              <span className="nav-icon">{item.icon}</span>
              <span>{item.label}</span>
            </NavLink>
          ))}
        </nav>

        <div className="sidebar-footer">
          <div className="sidebar-footer-title">飞书工作台</div>
          <div className="sidebar-footer-text">
            发布后将入口挂载到飞书工作台，员工可直接访问。
          </div>
        </div>
      </aside>

      <div className="main-area">
        <header className="topbar">
          <div>
            <div className="topbar-title">{pageTitle(location.pathname)}</div>
            <div className="topbar-subtitle">
              {me.primaryDepartmentName ?? '飞书'} · 台账管理系统
            </div>
          </div>

          <div className="topbar-right">
            <UserSwitcher />
            <div className="user-box">
              <Avatar size={32} className="user-avatar">
                {me.name.slice(0, 1)}
              </Avatar>
              <div className="user-meta">
                <div className="user-name">{me.name}</div>
                <div className="user-roles">
                  {me.roles.map((role) => (
                    <Tag key={role} size="small" color="arcoblue">
                      {ROLE_LABEL[role] ?? role}
                    </Tag>
                  ))}
                </div>
              </div>
            </div>
          </div>
        </header>

        <main className="content">
          <Outlet />
        </main>
      </div>
    </div>
  );
}
