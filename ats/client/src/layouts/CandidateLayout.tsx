import { Link, Outlet, useLocation } from 'react-router-dom';

export default function CandidateLayout() {
  const location = useLocation();
  const isHome = location.pathname === '/';
  return (
    <div className="min-h-screen bg-[#faf7f1] text-[hsl(218_30%_18%)]">
      <header className="sticky top-0 z-20 border-b border-[#e8e1d5] bg-[#faf7f1]/95 backdrop-blur">
        <div className="mx-auto flex h-14 max-w-[720px] items-center justify-between px-4">
          <Link to="/" className="flex items-center gap-2">
            <span className="grid h-7 w-7 place-items-center rounded-md bg-[hsl(218_40%_22%)] text-[11px] font-bold text-[#f6d9a8]">星</span>
            <span className="text-sm font-semibold tracking-wide">星海招聘</span>
          </Link>
          <Link to="/portal" className="rounded-md border border-[#d9cfbd] px-3 py-1.5 text-xs text-[#4b453c] hover:bg-white">
            查询我的投递
          </Link>
        </div>
      </header>
      <main className={isHome ? '' : 'mx-auto max-w-[720px] px-4 py-6'}>
        <Outlet />
      </main>
      <footer className="mx-auto max-w-[720px] px-4 py-8 text-center text-[11px] leading-relaxed text-[#8d8577]">
        星海招聘 · 候选人隐私受保护 · 投递即表示同意招聘流程中的数据使用
      </footer>
    </div>
  );
}
