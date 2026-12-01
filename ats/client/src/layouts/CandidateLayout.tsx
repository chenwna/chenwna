import { Link, NavLink, Outlet, useLocation } from 'react-router-dom';
import { ClipboardList, Home as HomeIcon, ShieldCheck } from 'lucide-react';

import { cn } from '@/lib/utils';

const NAV = [
  { to: '/', label: '职位机会', icon: HomeIcon, end: true },
  { to: '/portal', label: '投递进度', icon: ClipboardList, end: false },
];

export function CandidateLayout() {
  const location = useLocation();
  const isPortal = location.pathname.startsWith('/portal');

  return (
    <div className="flex min-h-screen flex-col bg-cream text-foreground">
      <header className="sticky top-0 z-40 border-b border-cream-border/80 bg-cream/90 backdrop-blur">
        <div className="mx-auto flex h-16 w-full max-w-6xl items-center justify-between gap-3 px-4 sm:px-6">
          <Link to="/" className="flex min-h-11 items-center gap-2.5">
            <span className="flex size-9 items-center justify-center rounded-lg bg-ink text-base font-semibold text-white">
              招
            </span>
            <span className="flex flex-col leading-tight">
              <span className="text-base font-semibold tracking-tight">青岚招聘</span>
              <span className="text-[11px] text-muted-foreground">让好工作被看见</span>
            </span>
          </Link>

          <nav className="flex items-center gap-1">
            {NAV.map((item) => {
              const active = item.end ? location.pathname === item.to : isPortal;
              return (
                <NavLink
                  key={item.to}
                  to={item.to}
                  className={cn(
                    'flex min-h-11 items-center gap-1.5 rounded-lg px-3 text-sm font-medium transition-colors',
                    active
                      ? 'bg-white text-ink shadow-sm'
                      : 'text-muted-foreground hover:bg-white/70 hover:text-ink',
                  )}
                >
                  <item.icon className="size-4" />
                  <span className="hidden sm:inline">{item.label}</span>
                </NavLink>
              );
            })}
          </nav>
        </div>
      </header>

      <main className="flex-1">
        <Outlet />
      </main>

      <footer className="mt-12 border-t border-cream-border bg-white/60">
        <div className="mx-auto flex w-full max-w-6xl flex-col gap-3 px-4 py-8 text-xs text-muted-foreground sm:flex-row sm:items-center sm:justify-between sm:px-6">
          <div className="flex items-center gap-2">
            <ShieldCheck className="size-4 text-primary" />
            <span>我们仅将你的信息用于招聘评估，支持隐私申请与数据删除。</span>
          </div>
          <div className="flex items-center gap-4">
            <Link to="/portal" className="hover:text-foreground">
              投递查询
            </Link>
            <Link to="/admin" className="hover:text-foreground">
              管理端
            </Link>
            <span>© {new Date().getFullYear()} 青岚招聘</span>
          </div>
        </div>
      </footer>
    </div>
  );
}

export default CandidateLayout;
