import { useState, type ComponentType } from 'react';
import { Link, NavLink, Outlet } from 'react-router-dom';
import {
  BarChart3,
  BellRing,
  BriefcaseBusiness,
  Building2,
  CalendarClock,
  FileText,
  LayoutDashboard,
  Link2,
  LockKeyhole,
  Menu,
  RefreshCw,
  ScrollText,
  Settings,
  ShieldCheck,
  Tags,
  Users,
  UserCheck,
} from 'lucide-react';

import { cn } from '@/lib/utils';
import { useAuth } from '@/lib/auth';
import { Button } from '@/components/ui/button';
import { Select, SelectContent, SelectItem, SelectTrigger, SelectValue } from '@/components/ui/select';
import { Sheet, SheetContent, SheetHeader, SheetTitle, SheetTrigger } from '@/components/ui/sheet';
import { LoadingBlock } from '@/components/common/EmptyState';

interface MenuItem {
  to: string;
  label: string;
  icon: ComponentType<{ className?: string }>;
  permission: string;
  end?: boolean;
}

interface MenuGroup {
  label: string;
  items: MenuItem[];
}

const MENU_GROUPS: MenuGroup[] = [
  {
    label: '概览',
    items: [
      { to: '/admin', label: '工作台', icon: LayoutDashboard, permission: 'dashboard.view', end: true },
      { to: '/admin/analytics', label: '数据分析', icon: BarChart3, permission: 'analytics.view' },
    ],
  },
  {
    label: '招聘流程',
    items: [
      { to: '/admin/applications', label: '投递管理', icon: FileText, permission: 'application.view' },
      { to: '/admin/interviews', label: '面试管理', icon: CalendarClock, permission: 'interview.manage' },
      { to: '/admin/offers', label: 'Offer 管理', icon: UserCheck, permission: 'offer.view' },
      { to: '/admin/approvals', label: 'Offer 审批', icon: ShieldCheck, permission: 'offer.approve' },
    ],
  },
  {
    label: '招聘配置',
    items: [
      { to: '/admin/jobs', label: '职位管理', icon: BriefcaseBusiness, permission: 'job.manage' },
      { to: '/admin/companies', label: '公司管理', icon: Building2, permission: 'company.manage' },
      { to: '/admin/skills', label: '技能标签', icon: Tags, permission: 'skill.manage' },
      { to: '/admin/links', label: '投递链接', icon: Link2, permission: 'link.manage' },
    ],
  },
  {
    label: '系统管理',
    items: [
      { to: '/admin/users', label: '用户管理', icon: Users, permission: 'user.manage' },
      { to: '/admin/roles', label: '角色与权限', icon: LockKeyhole, permission: 'role.manage' },
      { to: '/admin/notifications', label: '通知管理', icon: BellRing, permission: 'notification.manage' },
      { to: '/admin/settings', label: '系统设置', icon: Settings, permission: 'settings.manage' },
    ],
  },
  {
    label: '治理',
    items: [
      { to: '/admin/audit', label: '审计日志', icon: ScrollText, permission: 'audit.view' },
      { to: '/admin/privacy', label: '隐私治理', icon: LockKeyhole, permission: 'privacy.manage' },
    ],
  },
];

function NavItems({ groups, onNavigate }: { groups: MenuGroup[]; onNavigate?: () => void }) {
  return (
    <nav className="flex-1 space-y-5 overflow-y-auto px-3 py-4">
      {groups.map((group) => (
        <div key={group.label} className="space-y-1">
          <p className="px-3 text-[11px] font-medium uppercase tracking-wider text-sidebar-foreground/45">
            {group.label}
          </p>
          {group.items.map((item) => (
            <NavLink
              key={item.to}
              to={item.to}
              end={item.end}
              onClick={onNavigate}
              className={({ isActive }) =>
                cn(
                  'flex min-h-10 items-center gap-3 rounded-lg px-3 text-sm transition-colors',
                  isActive
                    ? 'bg-sidebar-accent font-medium text-white shadow-sm'
                    : 'text-sidebar-foreground/75 hover:bg-white/10 hover:text-white',
                )
              }
            >
              <item.icon className="size-4 shrink-0" />
              <span className="truncate">{item.label}</span>
            </NavLink>
          ))}
        </div>
      ))}
    </nav>
  );
}

function Brand() {
  return (
    <Link to="/admin" className="flex min-h-16 items-center gap-2.5 border-b border-sidebar-border px-5">
      <span className="flex size-9 items-center justify-center rounded-lg bg-gold text-sm font-semibold text-white">
        ATS
      </span>
      <span className="flex flex-col leading-tight">
        <span className="text-sm font-semibold text-white">青岚招聘</span>
        <span className="text-[11px] text-sidebar-foreground/55">招聘管理后台</span>
      </span>
    </Link>
  );
}

export function AdminLayout() {
  const { me, devUsers, loading, error, devUserId, setDevUserId, refresh, can } = useAuth();
  const [mobileOpen, setMobileOpen] = useState(false);

  const visibleGroups = MENU_GROUPS.map((group) => ({
    ...group,
    items: group.items.filter((item) => can(item.permission)),
  })).filter((group) => group.items.length > 0);

  const devOptions =
    devUsers.length > 0
      ? devUsers
      : [{ id: devUserId, name: '当前账号', roleNames: [], roleCodes: [], raw: {} }];

  return (
    <div className="flex min-h-screen bg-background text-foreground">
      <aside className="hidden w-60 shrink-0 flex-col bg-sidebar lg:flex">
        <Brand />
        <NavItems groups={visibleGroups} />
        <div className="border-t border-sidebar-border px-4 py-4 text-[11px] leading-relaxed text-sidebar-foreground/50">
          本地演示模式
          <br />
          身份通过 x-dev-user-id 传递
        </div>
      </aside>

      <div className="flex min-w-0 flex-1 flex-col">
        <header className="sticky top-0 z-30 flex h-16 items-center justify-between gap-3 border-b border-border bg-card/95 px-4 backdrop-blur sm:px-6">
          <div className="flex min-w-0 items-center gap-2">
            <Sheet open={mobileOpen} onOpenChange={setMobileOpen}>
              <SheetTrigger asChild>
                <Button variant="ghost" size="icon" className="lg:hidden" aria-label="打开菜单">
                  <Menu className="size-5" />
                </Button>
              </SheetTrigger>
              <SheetContent side="left" className="w-72 border-sidebar-border bg-sidebar p-0 text-sidebar-foreground">
                <SheetHeader className="sr-only">
                  <SheetTitle>管理菜单</SheetTitle>
                </SheetHeader>
                <Brand />
                <NavItems groups={visibleGroups} onNavigate={() => setMobileOpen(false)} />
              </SheetContent>
            </Sheet>
            <div className="min-w-0">
              <p className="truncate text-sm font-semibold">{me?.name ?? '招聘管理后台'}</p>
              <p className="truncate text-xs text-muted-foreground">
                {me?.roleNames.length ? me.roleNames.join(' · ') : '加载账号中…'}
              </p>
            </div>
          </div>

          <div className="flex items-center gap-2">
            <Select value={devUserId} onValueChange={setDevUserId}>
              <SelectTrigger className="h-10 w-[168px] text-xs sm:w-[200px]" aria-label="切换演示账号">
                <SelectValue placeholder="选择演示账号" />
              </SelectTrigger>
              <SelectContent>
                {devOptions.map((user) => (
                  <SelectItem key={user.id} value={user.id}>
                    {user.name}
                    {user.roleNames.length ? ` · ${user.roleNames[0]}` : ''}
                  </SelectItem>
                ))}
              </SelectContent>
            </Select>
            <Button
              variant="outline"
              size="icon"
              className="size-10"
              onClick={() => void refresh()}
              aria-label="刷新账号权限"
            >
              <RefreshCw className="size-4" />
            </Button>
            <Button variant="ghost" className="hidden h-10 sm:inline-flex" asChild>
              <Link to="/">前台首页</Link>
            </Button>
          </div>
        </header>

        <main className="flex-1 overflow-x-hidden px-4 py-6 sm:px-6 lg:px-8">
          {loading && !me ? (
            <LoadingBlock rows={8} label="正在加载账号与权限…" />
          ) : error && !me ? (
            <div className="mx-auto mt-16 max-w-md space-y-3 rounded-xl border border-border bg-card p-6 text-center">
              <p className="text-sm font-medium">无法进入管理端</p>
              <p className="text-xs text-muted-foreground">{error}</p>
              <Button onClick={() => void refresh()}>重试</Button>
            </div>
          ) : visibleGroups.length === 0 ? (
            <div className="mx-auto mt-16 max-w-md space-y-3 rounded-xl border border-border bg-card p-6 text-center">
              <p className="text-sm font-medium">当前账号没有后台权限</p>
              <p className="text-xs text-muted-foreground">
                请在右上角切换到管理员演示账号（如 u-admin）。
              </p>
            </div>
          ) : (
            <Outlet />
          )}
        </main>
      </div>
    </div>
  );
}

export default AdminLayout;
