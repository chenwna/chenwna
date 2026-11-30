import { useEffect, useState } from 'react';
import { Link, Navigate } from 'react-router-dom';
import {
  ArrowRight, BarChart3, ClipboardList, CalendarClock, ShieldCheck, Users, UserCog, Settings,
} from 'lucide-react';
import { useAuth } from '@/lib/auth';
import { http } from '@/lib/http';
import { MetricCard } from '@/components/common/MetricCard';
import { Chart, axisCommon } from '@/components/common/Chart';
import { Card, CardContent, CardHeader, CardTitle } from '@/components/ui/card';
import { PageHeader } from '@/components/common/PageHeader';
import { LoadingBlock } from '@/components/common/EmptyState';

interface DashboardData {
  metrics: { total: number; today: number; pendingScreen: number; pendingApprovals: number; upcomingInterviews: number };
  trend: { date: string; total: number }[];
  todos: { pendingScreen: number; pendingInterviews: number; offersToConfirm: number; pendingPrivacy: number };
}

export default function Dashboard() {
  const { can, me } = useAuth();
  const [data, setData] = useState<DashboardData | null>(null);
  const [loading, setLoading] = useState(true);

  useEffect(() => {
    if (!can('dashboard.view')) return;
    http.get('/admin/dashboard')
      .then((res) => setData(res.data))
      .catch(() => setData(null))
      .finally(() => setLoading(false));
  }, [can]);

  if (!can('dashboard.view')) {
    if (me?.permissions.includes('offer.approve')) return <Navigate to="/admin/approvals" replace />;
    return <LoadingBlock label="当前账号没有工作台权限" />;
  }
  if (loading) return <LoadingBlock />;
  if (!data) return <LoadingBlock label="工作台数据加载失败" />;

  const todoItems = [
    { label: '待初筛', value: data.todos.pendingScreen, to: '/admin/applications?status=submitted', icon: ClipboardList, tone: 'primary' as const },
    { label: '待安排面试', value: data.todos.pendingInterviews, to: '/admin/interviews', icon: CalendarClock, tone: 'amber' as const },
    { label: 'Offer 待确认', value: data.todos.offersToConfirm, to: '/admin/offers?offerStatus=sent', icon: ShieldCheck, tone: 'emerald' as const },
    { label: '隐私待处理', value: data.todos.pendingPrivacy, to: '/admin/privacy', icon: UserCog, tone: 'rose' as const },
  ].filter((item) => {
    if (item.to.startsWith('/admin/applications')) return can('application.view');
    if (item.to.startsWith('/admin/interviews')) return can('interview.manage');
    if (item.to.startsWith('/admin/offers')) return can('offer.view');
    if (item.to.startsWith('/admin/privacy')) return can('privacy.manage');
    return false;
  });

  return (
    <div className="space-y-5">
      <PageHeader title="工作台" description={`欢迎回来，${me?.user.name || ''}。今天也一起把招聘流程推进得更顺一点。`} />

      <div className="grid gap-3 sm:grid-cols-2 xl:grid-cols-5">
        <MetricCard label="总投递" value={data.metrics.total} icon={<Users className="h-4 w-4" />} />
        <MetricCard label="今日新增" value={data.metrics.today} tone="amber" icon={<BarChart3 className="h-4 w-4" />} />
        <MetricCard label="待初筛" value={data.metrics.pendingScreen} tone="primary" icon={<ClipboardList className="h-4 w-4" />} />
        <MetricCard label="待审批 Offer" value={data.metrics.pendingApprovals} tone="emerald" icon={<ShieldCheck className="h-4 w-4" />} />
        <MetricCard label="近 7 天面试" value={data.metrics.upcomingInterviews} tone="rose" icon={<CalendarClock className="h-4 w-4" />} />
      </div>

      <div className="grid gap-4 xl:grid-cols-[1.6fr_1fr]">
        <Card className="border-border/80 shadow-none">
          <CardHeader className="pb-2"><CardTitle className="text-sm">近 14 天投递趋势</CardTitle></CardHeader>
          <CardContent>
            <Chart
              height={280}
              option={{
                tooltip: { trigger: 'axis' },
                grid: { left: 36, right: 16, top: 16, bottom: 28 },
                xAxis: { type: 'category', data: data.trend.map((t) => t.date.slice(5)), ...axisCommon, boundaryGap: false },
                yAxis: { type: 'value', ...axisCommon },
                series: [{
                  type: 'line',
                  smooth: true,
                  symbolSize: 6,
                  data: data.trend.map((t) => t.total),
                  lineStyle: { color: '#1d4ed8', width: 2 },
                  itemStyle: { color: '#1d4ed8' },
                  areaStyle: {
                    color: {
                      type: 'linear', x: 0, y: 0, x2: 0, y2: 1,
                      colorStops: [{ offset: 0, color: 'rgba(29,78,216,0.18)' }, { offset: 1, color: 'rgba(29,78,216,0.02)' }],
                    },
                  },
                }],
              }}
            />
          </CardContent>
        </Card>

        <Card className="border-border/80 shadow-none">
          <CardHeader className="pb-2"><CardTitle className="text-sm">我的待办</CardTitle></CardHeader>
          <CardContent className="space-y-2">
            {todoItems.length === 0 ? (
              <div className="rounded-lg bg-slate-50 px-3 py-6 text-center text-xs text-muted-foreground">当前角色暂无待办入口</div>
            ) : todoItems.map((item) => {
              const Icon = item.icon;
              return (
                <Link key={item.label} to={item.to} className="flex items-center justify-between rounded-lg border border-border px-3 py-2.5 transition-colors hover:bg-slate-50">
                  <div className="flex items-center gap-2 text-sm">
                    <Icon className="h-4 w-4 text-muted-foreground" />
                    {item.label}
                  </div>
                  <div className="flex items-center gap-1 text-sm font-semibold tabular-nums">
                    {item.value}
                    <ArrowRight className="h-3.5 w-3.5 text-muted-foreground" />
                  </div>
                </Link>
              );
            })}
          </CardContent>
        </Card>
      </div>

      <Card className="border-border/80 shadow-none">
        <CardHeader className="pb-2"><CardTitle className="text-sm">快捷入口</CardTitle></CardHeader>
        <CardContent className="flex flex-wrap gap-2">
          {can('application.view') ? <Link className="rounded-lg border border-border px-3 py-2 text-xs hover:bg-slate-50" to="/admin/applications">投递管理</Link> : null}
          {can('link.manage') ? <Link className="rounded-lg border border-border px-3 py-2 text-xs hover:bg-slate-50" to="/admin/links">生成投递链接</Link> : null}
          {can('analytics.view') ? <Link className="rounded-lg border border-border px-3 py-2 text-xs hover:bg-slate-50" to="/admin/analytics">数据分析</Link> : null}
          {can('settings.manage') ? <Link className="rounded-lg border border-border px-3 py-2 text-xs hover:bg-slate-50" to="/admin/settings"><Settings className="mr-1 inline h-3.5 w-3.5" />系统设置</Link> : null}
        </CardContent>
      </Card>
    </div>
  );
}
