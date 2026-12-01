import { useCallback, useEffect, useMemo, useState } from 'react';
import { Link, Navigate } from 'react-router-dom';
import {
  ArrowRight,
  BriefcaseBusiness,
  CalendarClock,
  CheckCircle2,
  ClipboardList,
  FileCheck2,
  ShieldAlert,
} from 'lucide-react';
import { toast } from 'sonner';

import { PageHeader } from '@/components/common/PageHeader';
import { MetricCard } from '@/components/common/MetricCard';
import { Chart } from '@/components/common/Chart';
import { LoadingBlock } from '@/components/common/EmptyState';
import { EmptyState } from '@/components/common/EmptyState';
import { Card, CardContent, CardHeader, CardTitle } from '@/components/ui/card';
import { Badge } from '@/components/ui/badge';
import { Button } from '@/components/ui/button';
import {
  Table,
  TableBody,
  TableCell,
  TableHead,
  TableHeader,
  TableRow,
} from '@/components/ui/table';
import { http } from '@/lib/http';
import { getApiErrorMessage } from '@/lib/api-error';
import { fmtDate, fmtDateTime } from '@/lib/format';
import { useAuth } from '@/lib/auth';
import { APPLICATION_STATUS_LABELS, type ApplicationStatus } from '@shared/api.interface';

type AnyRecord = Record<string, any>;

const pickNumber = (source: AnyRecord, keys: string[]): number => {
  for (const key of keys) {
    const value = source?.[key];
    if (typeof value === 'number') return value;
    if (typeof value === 'string' && value.trim() !== '' && !Number.isNaN(Number(value))) {
      return Number(value);
    }
  }
  return 0;
};

const unwrapTrend = (raw: unknown): Array<{ date: string; count: number }> => {
  if (!Array.isArray(raw)) return [];
  return raw.map((item: any) => {
    if (Array.isArray(item)) return { date: String(item[0] ?? ''), count: Number(item[1] ?? 0) };
    return {
      date: String(item?.date ?? item?.day ?? item?.statDate ?? item?.label ?? ''),
      count: Number(item?.count ?? item?.total ?? item?.value ?? 0),
    };
  });
};

const statusLabel = (status?: string) =>
  status ? APPLICATION_STATUS_LABELS[status as ApplicationStatus] ?? status : '-';

export default function Dashboard() {
  const { can } = useAuth();
  const [loading, setLoading] = useState(true);
  const [data, setData] = useState<AnyRecord>({});

  const load = useCallback(async () => {
    setLoading(true);
    try {
      const res = await http.get('/admin/dashboard');
      setData(res.data ?? {});
    } catch (error) {
      toast.error(getApiErrorMessage(error, '工作台数据加载失败'));
    } finally {
      setLoading(false);
    }
  }, []);

  useEffect(() => {
    if (!can('dashboard.view')) {
      setLoading(false);
      return;
    }
    void load();
  }, [can, load]);

  const metrics = useMemo<AnyRecord>(
    () => data?.metrics ?? data?.stats ?? data?.summary ?? data ?? {},
    [data],
  );

  const statusCounts = useMemo<AnyRecord>(
    () => (metrics.statusCounts ?? metrics.status_counts ?? {}) as AnyRecord,
    [metrics],
  );
  const screeningCount = Number(statusCounts.screening ?? 0) + Number(statusCounts.submitted ?? 0);
  const interviewingCount =
    Number(statusCounts.interview_scheduling ?? 0) +
    Number(statusCounts.interview_mode_pending ?? 0) +
    Number(statusCounts.first_interview_passed ?? 0);
  const hiredCount = Number(statusCounts.hired ?? 0);

  const trend = useMemo(
    () =>
      unwrapTrend(
        data?.trend ?? data?.trends ?? data?.dailyTrend ?? data?.applicationTrend ?? data?.applicationsTrend,
      ),
    [data],
  );

  const recent = useMemo<AnyRecord[]>(() => {
    const list = data?.recentApplications ?? data?.recent ?? data?.latestApplications ?? [];
    return Array.isArray(list) ? list.slice(0, 6) : [];
  }, [data]);

  const todos = useMemo(() => {
    const raw = data?.todos ?? data?.pendingTodos ?? data?.todosList;
    if (Array.isArray(raw) && raw.length > 0) {
      return raw.map((item: any, index: number) => ({
        key: String(item?.key ?? item?.type ?? index),
        title: String(item?.title ?? item?.label ?? item?.name ?? '待办事项'),
        count: Number(item?.count ?? item?.total ?? item?.value ?? 0),
        href: String(item?.href ?? item?.path ?? item?.to ?? '/admin'),
      }));
    }
    const fallback = [
      { key: 'screening', title: '待初筛投递', count: screeningCount || pickNumber(metrics, ['pendingScreening', 'screening', 'submitted']), href: '/admin/applications?status=submitted', icon: ClipboardList },
      { key: 'interview', title: '待安排面试', count: interviewingCount || pickNumber(metrics, ['interviewScheduling', 'interviewPending', 'pendingInterview']), href: '/admin/applications?status=interview_mode_pending', icon: CalendarClock },
      { key: 'approval', title: '待审批 Offer', count: pickNumber(metrics, ['pendingApproval', 'pendingApprovals', 'offerPendingApproval']), href: '/admin/approvals', icon: FileCheck2 },
      { key: 'privacy', title: '待处理隐私申请', count: pickNumber(metrics, ['pendingPrivacy', 'privacyPending']), href: '/admin/privacy', icon: ShieldAlert },
    ];
    return fallback.filter((item) => item.count > 0 || item.key === 'screening');
  }, [data, metrics]);

  const chartOption = useMemo<any>(() => {
    const dates = trend.map((item) => fmtDate(item.date));
    const values = trend.map((item) => item.count);
    return {
      tooltip: { trigger: 'axis' },
      grid: { left: 12, right: 16, top: 24, bottom: 8, containLabel: true },
      xAxis: {
        type: 'category',
        data: dates,
        boundaryGap: false,
        axisLine: { lineStyle: { color: '#e5e7eb' } },
        axisLabel: { color: '#94a3b8' },
      },
      yAxis: {
        type: 'value',
        splitLine: { lineStyle: { color: '#f1f5f9' } },
        axisLabel: { color: '#94a3b8' },
      },
      series: [
        {
          name: '投递量',
          type: 'line',
          smooth: true,
          showSymbol: false,
          data: values,
          lineStyle: { width: 2.5, color: 'hsl(214 62% 32%)' },
          itemStyle: { color: 'hsl(214 62% 32%)' },
          areaStyle: {
            color: {
              type: 'linear',
              x: 0,
              y: 0,
              x2: 0,
              y2: 1,
              colorStops: [
                { offset: 0, color: 'hsla(214, 62%, 32%, 0.25)' },
                { offset: 1, color: 'hsla(214, 62%, 32%, 0.02)' },
              ],
            },
          },
        },
      ],
    };
  }, [trend]);

  if (!can('dashboard.view')) {
    if (can('offer.approve')) return <Navigate to="/admin/approvals" replace />;
    if (can('audit.view')) return <Navigate to="/admin/audit" replace />;
    return <Navigate to="/admin/applications" replace />;
  }

  if (loading) {
    return (
      <div className="space-y-6">
        <PageHeader title="工作台" description="今日招聘动态与待办事项" />
        <LoadingBlock />
      </div>
    );
  }

  return (
    <div className="space-y-6">
      <PageHeader
        title="工作台"
        description="今日招聘动态与待办事项"
        actions={
          <Button variant="outline" onClick={() => void load()}>
            刷新数据
          </Button>
        }
      />

      <div className="grid gap-4 sm:grid-cols-2 xl:grid-cols-6">
        <MetricCard label="累计投递" value={pickNumber(metrics, ['totalApplications', 'applicationTotal', 'total'])} hint="全部候选人投递" />
        <MetricCard label="今日新增" value={pickNumber(metrics, ['todayApplications', 'newToday', 'todayCount', 'todaySubmitted'])} hint="今日新投递" />
        <MetricCard label="初筛中" value={screeningCount || pickNumber(metrics, ['screening', 'pendingScreening'])} hint="等待初筛处理" />
        <MetricCard label="面试中" value={interviewingCount || pickNumber(metrics, ['interviewing', 'interviewScheduling', 'interviewCount'])} hint="面试流程进行中" />
        <MetricCard label="待审批 Offer" value={pickNumber(metrics, ['pendingApproval', 'pendingApprovals', 'offerPendingApproval'])} hint="等待审批人处理" />
        <MetricCard label="已录用" value={hiredCount || pickNumber(metrics, ['hired', 'hiredCount'])} hint="成功入职人数" />
      </div>

      <div className="grid gap-6 xl:grid-cols-3">
        <Card className="xl:col-span-2">
          <CardHeader className="flex flex-row items-center justify-between">
            <CardTitle className="text-base">近 30 天投递趋势</CardTitle>
            <Badge variant="secondary">{trend.reduce((sum, item) => sum + item.count, 0)} 份</Badge>
          </CardHeader>
          <CardContent>
            {trend.length > 0 ? (
              <Chart option={chartOption} height={300} />
            ) : (
              <EmptyState title="暂无趋势数据" description="有新的投递后这里会展示趋势曲线" />
            )}
          </CardContent>
        </Card>

        <Card>
          <CardHeader>
            <CardTitle className="text-base">待办事项</CardTitle>
          </CardHeader>
          <CardContent className="space-y-3">
            {todos.length === 0 ? (
              <EmptyState title="暂无待办" description="所有事项都已处理完毕" />
            ) : (
              todos.map((todo) => (
                <Link
                  key={todo.key}
                  to={todo.href}
                  className="flex items-center justify-between rounded-lg border px-4 py-3 transition-colors hover:bg-muted/60"
                >
                  <div className="flex items-center gap-3">
                    <span className="flex size-9 items-center justify-center rounded-md bg-primary/10 text-primary">
                      {todo.key === 'approval' ? <FileCheck2 className="size-4" /> : todo.key === 'interview' ? <CalendarClock className="size-4" /> : todo.key === 'privacy' ? <ShieldAlert className="size-4" /> : <ClipboardList className="size-4" />}
                    </span>
                    <span className="text-sm font-medium">{todo.title}</span>
                  </div>
                  <div className="flex items-center gap-2">
                    <Badge variant={todo.count > 0 ? 'default' : 'secondary'}>{todo.count}</Badge>
                    <ArrowRight className="size-4 text-muted-foreground" />
                  </div>
                </Link>
              ))
            )}
          </CardContent>
        </Card>
      </div>

      <Card>
        <CardHeader className="flex flex-row items-center justify-between">
          <CardTitle className="text-base">最近投递</CardTitle>
          <Button variant="ghost" size="sm" asChild>
            <Link to="/admin/applications">
              查看全部 <ArrowRight className="size-4" />
            </Link>
          </Button>
        </CardHeader>
        <CardContent className="p-0">
          {recent.length === 0 ? (
            <div className="p-6">
              <EmptyState title="暂无投递记录" description="发布职位并生成投递链接后即可收到候选人投递" />
            </div>
          ) : (
            <Table>
              <TableHeader>
                <TableRow>
                  <TableHead>投递编号</TableHead>
                  <TableHead>候选人</TableHead>
                  <TableHead>应聘职位</TableHead>
                  <TableHead>状态</TableHead>
                  <TableHead>投递时间</TableHead>
                  <TableHead className="text-right">操作</TableHead>
                </TableRow>
              </TableHeader>
              <TableBody>
                {recent.map((item) => (
                  <TableRow key={item?.id}>
                    <TableCell className="font-mono text-xs">{item?.applicationNo ?? '-'}</TableCell>
                    <TableCell>{item?.candidateName ?? item?.candidate?.name ?? '-'}</TableCell>
                    <TableCell>
                      <div className="flex items-center gap-1.5">
                        <BriefcaseBusiness className="size-3.5 text-muted-foreground" />
                        {item?.jobTitle ?? item?.job?.title ?? '-'}
                      </div>
                    </TableCell>
                    <TableCell>
                      <Badge variant="outline">{statusLabel(item?.status)}</Badge>
                    </TableCell>
                    <TableCell className="text-muted-foreground">
                      {fmtDateTime(item?.submittedAt ?? item?.createdAt)}
                    </TableCell>
                    <TableCell className="text-right">
                      <Button variant="ghost" size="sm" asChild>
                        <Link to={`/admin/applications/${item?.id}`}>详情</Link>
                      </Button>
                    </TableCell>
                  </TableRow>
                ))}
              </TableBody>
            </Table>
          )}
        </CardContent>
      </Card>

      {!can('analytics.view') && (
        <p className="flex items-center gap-2 text-xs text-muted-foreground">
          <CheckCircle2 className="size-3.5" /> 部分统计指标需「数据分析」权限查看完整报表。
        </p>
      )}
    </div>
  );
}
