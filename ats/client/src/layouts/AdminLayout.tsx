import { NavLink, Outlet, useNavigate } from 'react-router-dom';
import {
  BarChart3, Bell, Briefcase, Building2, CalendarClock, ClipboardList, FileSearch,
  LayoutDashboard, Link2, Lock, ScrollText, Settings, ShieldCheck, Tags, UserCog, Users, GitBranch,
} from 'lucide-react';
import { useAuth } from '@/lib/auth';
import { cn } from '@/lib/utils';
import { Button } from '@/components/ui/button';
import { Select, SelectContent, SelectItem, SelectTrigger, SelectValue } from '@/components/ui/select';
import { LoadingBlock } from '@/components/common/EmptyState';

const NAV_ITEMS = [
  { to: '/admin', label: '工作台', icon: LayoutDashboard, permissions: ['dashboard.view'], end: true },
  { to: '/admin/applications', label: '投递管理', icon: ClipboardList, permissions: ['application.view'] },
  { to: '/admin/interviews', label: '面试管理', icon: CalendarClock, permissions: ['interview.manage'] },
  { to: '/admin/offers', label: 'Offer 管理', icon: FileSearch, permissions: ['offer.view'] },
  { to: '/admin/approvals', label: '审批中心', icon: ShieldCheck, permissions: ['offer.approve'] },
  { to: '/admin/analytics', label: '数据分析', icon: BarChart3, permissions: ['analytics.view'] },
  { to: '/admin/links', label: '投递链接', icon: Link2, permissions: ['link.manage'] },
  { to: '/admin/companies', label: '公司管理', icon: Building2, permissions: ['company.manage'] },
  { to: '/admin/jobs', label: '职位与分类', icon: Briefcase, permissions: ['job.manage', 'category.manage'] },
  { to: '/admin/skills', label: '技能标签', icon: Tags, permissions: ['skill.manage'] },
  { to: '/admin/users', label: '用户管理', icon: Users, permissions: ['user.manage'] },
  { to: '/admin/roles', label: '角色与权限', icon: Lock, permissions: ['role.manage'] },
  { to: '/admin/notifications', label: '通知管理', icon: Bell, permissions: ['notification.manage'] },
  { to: '/admin/audit', label: '审计日志', icon: ScrollText, permissions: ['audit.view'] },
  { to: '/admin/privacy', label: '隐私申请', icon: UserCog, permissions: ['privacy.manage'] },
  { to: '/admin/settings', label: '系统设置', icon: Settings, permissions: ['settings.manage'] },
];

export default function AdminLayout() {
  const { me, devUsers, loading, error, devUserId, setDevUserId, refresh, can } = useAuth();
  const navigate = useNavigate();

  if (loading) {
    return <div className="flex min-h-screen items-center justify-center bg-[hsl(210_20%_98%)]"><LoadingBlock /></div>;
  }

  if (!me) {
    return (
      <div className="flex min-h-screen items-center justify-center bg-[hsl(210_20%_98%)] px-4">
        <div className="w-full max-w-md rounded-2xl border border-border bg-white p-6 shadow-sm">
          <div className="mb-1 flex items-center gap-2 text-lg font-semibold">
            <GitBranch className="h-5 w-5 text-primary" />
            招聘管理系统
          </div>
          <p className="mb-4 text-sm text-muted-foreground">{error || '请先选择演示账号进入管理端'}</p>
          {devUsers.length ? (
            <>
              <label className="mb-1 block text-xs text-muted-foreground">演示账号（本地模式）</label>
              <Select value={devUserId} onValueChange={setDevUserId}>
                <SelectTrigger className="h-11"><SelectValue placeholder="选择账号" /></SelectTrigger>
                <SelectContent>
                  {devUsers.map((u) => (
                    <SelectItem key={u.id} value={u.id}>
                      {u.name} · {u.roles.join(' / ') || '未分配角色'}
                    </SelectItem>
                  ))}
                </SelectContent>
              </Select>
              <Button className="mt-4 h-11 w-full" onClick={() => void refresh()}>进入管理端</Button>
            </>
          ) : (
            <div className="rounded-lg bg-amber-50 p-3 text-xs leading-relaxed text-amber-800">
              数据库尚未初始化或未配置。请先在服务端配置 MYSQL_* 环境变量，并执行
              <code className="mx-1 rounded bg-white px-1">npm run db:seed</code>
              生成演示数据。
              <Button variant="outline" size="sm" className="mt-3 w-full" onClick={() => void refresh()}>
                重新检查
              </Button>
            </div>
          )}
        </div>
      </div>
    );
  }

  const visibleItems = NAV_ITEMS.filter((item) => item.permissions.some((p) => can(p)));

  return (
    <div className="flex min-h-screen bg-[hsl(210_20%_98%)]">
      <aside className="hidden w-60 shrink-0 flex-col bg-[hsl(215_45%_16%)] text-slate-100 lg:flex">
        <div className="flex h-16 items-center gap-2 border-b border-white/10 px-5">
          <div className="grid h-8 w-8 place-items-center rounded-lg bg-[hsl(32_82%_48%)] text-sm font-bold text-white">ATS</div>
          <div>
            <div className="text-sm font-semibold">招聘管理系统</div>
            <div className="text-[11px] text-slate-400">Applicant Tracking</div>
          </div>
        </div>
        <nav className="flex-1 space-y-0.5 overflow-y-auto p-2">
          {visibleItems.map((item) => {
            const Icon = item.icon;
            return (
              <NavLink
                key={item.to}
                to={item.to}
                end={item.end}
                className={({ isActive }) =>
                  cn(
                    'flex items-center gap-2.5 rounded-lg px-3 py-2 text-sm text-slate-300 transition-colors hover:bg-white/10 hover:text-white',
                    isActive && 'bg-white/12 text-white shadow-sm',
                  )
                }
              >
                <Icon className="h-4 w-4" />
                {item.label}
              </NavLink>
            );
          })}
        </nav>
        <div className="border-t border-white/10 p-3 text-[11px] text-slate-400">
          {me.authMode === 'local' ? '本地演示模式' : '妙搭平台模式'}
        </div>
      </aside>

      <div className="flex min-w-0 flex-1 flex-col">
        <header className="flex h-16 items-center justify-between gap-3 border-b border-border bg-white px-4 md:px-6">
          <div className="flex min-w-0 items-center gap-3">
            <div className="truncate text-sm font-medium text-foreground">招聘工作台</div>
            <span className="hidden rounded-full bg-slate-100 px-2 py-0.5 text-[11px] text-slate-500 md:inline">
              {me.roles.map((r) => r.name).join(' / ')}
            </span>
          </div>
          <div className="flex items-center gap-2">
            {me.authMode === 'local' && devUsers.length ? (
              <Select value={devUserId} onValueChange={(value) => { setDevUserId(value); navigate('/admin'); }}>
                <SelectTrigger className="h-9 w-[190px] text-xs">
                  <SelectValue />
                </SelectTrigger>
                <SelectContent>
                  {devUsers.map((u) => (
                    <SelectItem key={u.id} value={u.id}>
                      {u.name} · {u.roles.join('/') || '未分配角色'}
                    </SelectItem>
                  ))}
                </SelectContent>
              </Select>
            ) : null}
            <div className="hidden items-center gap-2 md:flex">
              <div className="grid h-8 w-8 place-items-center rounded-full bg-primary/10 text-xs font-semibold text-primary">
                {me.user.name.slice(0, 1)}
              </div>
              <div className="text-xs">
                <div className="font-medium text-foreground">{me.user.name}</div>
                <div className="text-muted-foreground">{me.user.account || me.user.platformUserId}</div>
              </div>
            </div>
          </div>
        </header>

        <div className="flex gap-1 overflow-x-auto border-b border-border bg-white px-3 py-2 lg:hidden">
          {visibleItems.map((item) => (
            <NavLink
              key={item.to}
              to={item.to}
              end={item.end}
              className={({ isActive }) =>
                cn(
                  'whitespace-nowrap rounded-md px-2.5 py-1.5 text-xs text-slate-600',
                  isActive && 'bg-primary/10 font-medium text-primary',
                )
              }
            >
              {item.label}
            </NavLink>
          ))}
        </div>

        <main className="min-w-0 flex-1 p-4 md:p-6">
          <Outlet />
        </main>
      </div>
    </div>
  );
}
