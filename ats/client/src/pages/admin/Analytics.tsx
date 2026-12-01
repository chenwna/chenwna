import { useCallback, useEffect, useMemo, useState } from 'react';
import { format, subDays } from 'date-fns';
import { Settings2 } from 'lucide-react';
import { toast } from 'sonner';

import { PageHeader } from '@/components/common/PageHeader';
import { MetricCard } from '@/components/common/MetricCard';
import { Chart } from '@/components/common/Chart';
import { LoadingBlock } from '@/components/common/EmptyState';
import { EmptyState } from '@/components/common/EmptyState';
import { Badge } from '@/components/ui/badge';
import { Button } from '@/components/ui/button';
import { Card, CardContent, CardHeader, CardTitle } from '@/components/ui/card';
import {
  Dialog,
  DialogContent,
  DialogDescription,
  DialogFooter,
  DialogHeader,
  DialogTitle,
} from '@/components/ui/dialog';
import { Input } from '@/components/ui/input';
import { Label } from '@/components/ui/label';
import {
  Select,
  SelectContent,
  SelectItem,
  SelectTrigger,
  SelectValue,
} from '@/components/ui/select';
import { http } from '@/lib/http';
import { getApiErrorMessage } from '@/lib/api-error';
import { fmtDate } from '@/lib/format';
import {
  APPLICATION_STATUS_LABELS,
  DEFAULT_MATCH_WEIGHTS,
  INTERVIEW_RESULT_LABELS,
  MATCH_WEIGHT_KEYS,
  MATCH_WEIGHT_LABELS,
  OFFER_FLOW_STATUS_LABELS,
  type MatchWeightKey,
  type MatchWeights,
} from '@shared/api.interface';

type AnyRecord = Record<string, any>;
type Pair = { name: string; value: number };

const COLORS = ['#2f5d8a', '#2aa198', '#e0a800', '#d97706', '#8b5cf6', '#ec4899', '#0ea5e9', '#22c55e', '#f97316', '#64748b'];

const toPairs = (raw: any, labelMap?: Record<string, string>): Pair[] => {
  if (!raw) return [];
  if (Array.isArray(raw)) {
    return raw
      .map((item) => ({
        name: String(labelMap?.[item?.name ?? item?.label ?? item?.key ?? item?.status] ?? item?.name ?? item?.label ?? item?.key ?? item?.status ?? ''),
        value: Number(item?.value ?? item?.count ?? item?.total ?? 0),
      }))
      .filter((item) => item.name);
  }
  if (typeof raw === 'object') {
    return Object.entries(raw)
      .map(([key, value]: [string, any]) => ({
        name: labelMap?.[key] ?? key,
        value: Number(typeof value === 'object' ? value?.count ?? value?.value ?? value?.total ?? 0 : value),
      }))
      .filter((item) => item.name);
  }
  return [];
};

const toTrend = (raw: any): Array<{ date: string; count: number }> => {
  if (!Array.isArray(raw)) return [];
  return raw.map((item: any) => {
    if (Array.isArray(item)) return { date: String(item[0] ?? ''), count: Number(item[1] ?? 0) };
    return {
      date: String(item?.date ?? item?.day ?? item?.statDate ?? item?.label ?? ''),
      count: Number(item?.count ?? item?.total ?? item?.value ?? 0),
    };
  });
};

const pickNumber = (source: AnyRecord, keys: string[]) => {
  for (const key of keys) {
    const value = source?.[key];
    if (typeof value === 'number') return value;
    if (typeof value === 'string' && value && !Number.isNaN(Number(value))) return Number(value);
  }
  return 0;
};

const baseGrid = { left: 16, right: 20, top: 28, bottom: 12, containLabel: true };

export default function Analytics() {
  const [startDate, setStartDate] = useState(format(subDays(new Date(), 29), 'yyyy-MM-dd'));
  const [endDate, setEndDate] = useState(format(new Date(), 'yyyy-MM-dd'));
  const [companyId, setCompanyId] = useState('all');
  const [jobId, setJobId] = useState('all');
  const [companies, setCompanies] = useState<AnyRecord[]>([]);
  const [jobs, setJobs] = useState<AnyRecord[]>([]);
  const [data, setData] = useState<AnyRecord>({});
  const [loading, setLoading] = useState(true);

  const [weightsOpen, setWeightsOpen] = useState(false);
  const [weights, setWeights] = useState<MatchWeights>(DEFAULT_MATCH_WEIGHTS);
  const [weightSaving, setWeightSaving] = useState(false);

  const load = useCallback(async () => {
    setLoading(true);
    try {
      const res = await http.get('/admin/analytics/overview', {
        params: {
          startDate,
          endDate,
          companyId: companyId === 'all' ? undefined : companyId,
          jobId: jobId === 'all' ? undefined : jobId,
        },
      });
      setData(res.data ?? {});
    } catch (error) {
      toast.error(getApiErrorMessage(error, '分析数据加载失败'));
      setData({});
    } finally {
      setLoading(false);
    }
  }, [startDate, endDate, companyId, jobId]);

  useEffect(() => {
    void load();
  }, [load]);

  useEffect(() => {
    const fetchOptions = async () => {
      try {
        const [companyRes, jobRes] = await Promise.all([http.get('/admin/companies'), http.get('/admin/jobs')]);
        setCompanies(Array.isArray(companyRes.data) ? companyRes.data : companyRes.data?.items ?? []);
        setJobs(Array.isArray(jobRes.data) ? jobRes.data : jobRes.data?.items ?? []);
      } catch {
        // ignore
      }
    };
    void fetchOptions();
  }, []);

  const metrics = useMemo<AnyRecord>(() => data?.metrics ?? data?.summary ?? data?.kpis ?? data ?? {}, [data]);

  const trend = useMemo(
    () => toTrend(data?.trend ?? data?.applicationTrend ?? data?.dailyTrend ?? data?.trends),
    [data],
  );
  const statusPairs = useMemo(
    () => toPairs(data?.statusDistribution ?? data?.statusStats ?? data?.statuses, APPLICATION_STATUS_LABELS as Record<string, string>),
    [data],
  );
  const funnelPairs = useMemo(() => toPairs(data?.funnel ?? data?.conversionFunnel), [data]);
  const companyPairs = useMemo(() => toPairs(data?.companyDistribution ?? data?.companies), [data]);
  const jobPairs = useMemo(() => toPairs(data?.jobDistribution ?? data?.jobs ?? data?.topJobs).slice(0, 8), [data]);
  const educationPairs = useMemo(() => toPairs(data?.educationDistribution ?? data?.educations), [data]);
  const channelPairs = useMemo(() => toPairs(data?.channelDistribution ?? data?.channels), [data]);
  const interviewPairs = useMemo(
    () => toPairs(data?.interviewResultDistribution ?? data?.interviewResults, INTERVIEW_RESULT_LABELS as Record<string, string>),
    [data],
  );
  const offerPairs = useMemo(
    () => toPairs(data?.offerStatusDistribution ?? data?.offerStatuses, OFFER_FLOW_STATUS_LABELS as Record<string, string>),
    [data],
  );
  const matchPairs = useMemo(() => toPairs(data?.matchScoreDistribution ?? data?.matchScores), [data]);

  const totalWeight = MATCH_WEIGHT_KEYS.reduce((sum, key) => sum + (Number(weights[key]) || 0), 0);

  const openWeights = async () => {
    setWeightsOpen(true);
    try {
      const res = await http.get('/admin/settings');
      const raw = res.data?.matchWeights ?? res.data?.match_weights ?? res.data?.settings?.matchWeights;
      if (raw && typeof raw === 'object') {
        setWeights({ ...DEFAULT_MATCH_WEIGHTS, ...raw });
      } else if (Array.isArray(res.data)) {
        const row = res.data.find((item: any) => item.settingKey === 'match_weights');
        if (row?.value) setWeights({ ...DEFAULT_MATCH_WEIGHTS, ...row.value });
      }
    } catch {
      // 使用默认权重
    }
  };

  const saveWeights = async () => {
    if (totalWeight !== 100) {
      toast.warning('五项权重之和需等于 100');
      return;
    }
    setWeightSaving(true);
    try {
      await http.put('/admin/settings', { matchWeights: weights });
      toast.success('匹配权重已保存');
      setWeightsOpen(false);
      await load();
    } catch (error) {
      toast.error(getApiErrorMessage(error, '权重保存失败'));
    } finally {
      setWeightSaving(false);
    }
  };

  const lineOption = useMemo(
    () => ({
      tooltip: { trigger: 'axis' },
      grid: baseGrid,
      xAxis: { type: 'category', boundaryGap: false, data: trend.map((item) => fmtDate(item.date)), axisLabel: { color: '#94a3b8' } },
      yAxis: { type: 'value', splitLine: { lineStyle: { color: '#f1f5f9' } }, axisLabel: { color: '#94a3b8' } },
      series: [{
        type: 'line',
        smooth: true,
        showSymbol: false,
        data: trend.map((item) => item.count),
        lineStyle: { width: 2.5, color: COLORS[0] },
        itemStyle: { color: COLORS[0] },
        areaStyle: { color: 'rgba(47,93,138,0.14)' },
      }],
    }),
    [trend],
  );

  const pieOption = (pairs: Pair[], radius: Array<string | number> = ['45%', '70%']) => ({
    tooltip: { trigger: 'item' },
    legend: { bottom: 0, type: 'scroll', textStyle: { fontSize: 11 } },
    color: COLORS,
    series: [{
      type: 'pie',
      radius,
      center: ['50%', '45%'],
      avoidLabelOverlap: true,
      itemStyle: { borderColor: '#fff', borderWidth: 2 },
      label: { show: false },
      data: pairs,
    }],
  });

  const barOption = (pairs: Pair[], horizontal = false) => ({
    tooltip: { trigger: 'axis' },
    grid: baseGrid,
    color: COLORS,
    xAxis: horizontal
      ? { type: 'value', splitLine: { lineStyle: { color: '#f1f5f9' } }, axisLabel: { color: '#94a3b8' } }
      : { type: 'category', data: pairs.map((item) => item.name), axisLabel: { color: '#64748b', interval: 0, rotate: pairs.length > 5 ? 20 : 0 } },
    yAxis: horizontal
      ? { type: 'category', data: pairs.map((item) => item.name), axisLabel: { color: '#64748b' } }
      : { type: 'value', splitLine: { lineStyle: { color: '#f1f5f9' } }, axisLabel: { color: '#94a3b8' } },
    series: [{
      type: 'bar',
      data: pairs.map((item) => item.value),
      barMaxWidth: 32,
      itemStyle: { borderRadius: [4, 4, 0, 0], color: COLORS[0] },
    }],
  });

  const funnelOption = {
    tooltip: { trigger: 'item', formatter: '{b}: {c}' },
    legend: { bottom: 0 },
    color: COLORS,
    series: [{
      type: 'funnel',
      left: '12%',
      width: '76%',
      top: 16,
      bottom: 36,
      minSize: '20%',
      sort: 'descending',
      gap: 2,
      label: { show: true, position: 'inside', formatter: '{b} {c}' },
      data: funnelPairs,
    }],
  };

  const charts: Array<{ title: string; option: any; empty: boolean }> = [
    { title: '投递趋势', option: lineOption, empty: trend.length === 0 },
    { title: '投递状态分布', option: pieOption(statusPairs), empty: statusPairs.length === 0 },
    { title: '招聘漏斗转化', option: funnelOption, empty: funnelPairs.length === 0 },
    { title: '公司投递分布', option: barOption(companyPairs), empty: companyPairs.length === 0 },
    { title: '热门职位 TOP', option: barOption(jobPairs, true), empty: jobPairs.length === 0 },
    { title: '学历分布', option: pieOption(educationPairs, ['40%', '66%']), empty: educationPairs.length === 0 },
    { title: '来源渠道分布', option: pieOption(channelPairs, ['40%', '66%']), empty: channelPairs.length === 0 },
    { title: '面试结果分布', option: barOption(interviewPairs), empty: interviewPairs.length === 0 },
    { title: 'Offer 状态分布', option: pieOption(offerPairs), empty: offerPairs.length === 0 },
    { title: '匹配分分布', option: barOption(matchPairs), empty: matchPairs.length === 0 },
  ];

  return (
    <div className="space-y-5">
      <PageHeader
        title="数据分析"
        description="招聘漏斗、渠道效果与 Offer 转化全景"
        actions={
          <Button variant="outline" onClick={() => void openWeights()}>
            <Settings2 className="size-4" /> 匹配权重
          </Button>
        }
      />

      <Card>
        <CardContent className="flex flex-wrap items-end gap-3 p-4">
          <div className="space-y-1.5">
            <Label>开始日期</Label>
            <Input type="date" value={startDate} onChange={(event) => setStartDate(event.target.value)} />
          </div>
          <div className="space-y-1.5">
            <Label>结束日期</Label>
            <Input type="date" value={endDate} onChange={(event) => setEndDate(event.target.value)} />
          </div>
          <div className="w-44 space-y-1.5">
            <Label>公司</Label>
            <Select value={companyId} onValueChange={(value) => { setCompanyId(value); setJobId('all'); }}>
              <SelectTrigger className="w-full"><SelectValue /></SelectTrigger>
              <SelectContent>
                <SelectItem value="all">全部公司</SelectItem>
                {companies.map((company) => <SelectItem key={company.id} value={company.id}>{company.name}</SelectItem>)}
              </SelectContent>
            </Select>
          </div>
          <div className="w-44 space-y-1.5">
            <Label>职位</Label>
            <Select value={jobId} onValueChange={setJobId}>
              <SelectTrigger className="w-full"><SelectValue /></SelectTrigger>
              <SelectContent>
                <SelectItem value="all">全部职位</SelectItem>
                {jobs.filter((job) => companyId === 'all' || job.companyId === companyId).map((job) => (
                  <SelectItem key={job.id} value={job.id}>{job.title}</SelectItem>
                ))}
              </SelectContent>
            </Select>
          </div>
          <Button onClick={() => void load()} disabled={loading}>查询</Button>
          <Badge variant="secondary">{fmtDate(startDate)} ~ {fmtDate(endDate)}</Badge>
        </CardContent>
      </Card>

      <div className="grid gap-4 sm:grid-cols-2 xl:grid-cols-6">
        <MetricCard label="投递总量" value={pickNumber(metrics, ['totalApplications', 'applications', 'total'])} hint="筛选区间内投递" />
        <MetricCard label="面试场次" value={pickNumber(metrics, ['interviews', 'interviewCount', 'totalInterviews'])} hint="已安排面试" />
        <MetricCard label="发出 Offer" value={pickNumber(metrics, ['offers', 'offerCount', 'totalOffers', 'sentOffers'])} hint="全部 Offer" />
        <MetricCard label="已录用" value={pickNumber(metrics, ['hired', 'hiredCount'])} hint="确认入职人数" />
        <MetricCard label="Offer 接受率" value={`${pickNumber(metrics, ['offerAcceptanceRate', 'acceptRate', 'conversionRate'])}%`} hint="确认 / 发送" />
        <MetricCard label="平均匹配分" value={pickNumber(metrics, ['avgMatchScore', 'averageMatchScore'])} hint="候选人岗位适配" />
      </div>

      {loading ? (
        <LoadingBlock />
      ) : (
        <div className="grid gap-6 xl:grid-cols-2">
          {charts.map((chart) => (
            <Card key={chart.title} className={chart.title === '投递趋势' ? 'xl:col-span-2' : undefined}>
              <CardHeader>
                <CardTitle className="text-base">{chart.title}</CardTitle>
              </CardHeader>
              <CardContent>
                {chart.empty ? (
                  <EmptyState title="暂无数据" description="筛选区间内没有可分析的数据" />
                ) : (
                  <Chart option={chart.option} height={chart.title === '投递趋势' ? 300 : 280} />
                )}
              </CardContent>
            </Card>
          ))}
        </div>
      )}

      <Dialog open={weightsOpen} onOpenChange={setWeightsOpen}>
        <DialogContent>
          <DialogHeader>
            <DialogTitle>匹配权重设置</DialogTitle>
            <DialogDescription>五项权重之和必须为 100，保存后重新计算候选人匹配分。</DialogDescription>
          </DialogHeader>
          <div className="space-y-4">
            {MATCH_WEIGHT_KEYS.map((key: MatchWeightKey) => (
              <div key={key} className="flex items-center justify-between gap-4">
                <Label className="w-24">{MATCH_WEIGHT_LABELS[key]}</Label>
                <Input
                  type="number"
                  min={0}
                  max={100}
                  value={weights[key]}
                  onChange={(event) => setWeights((prev) => ({ ...prev, [key]: Number(event.target.value) }))}
                  className="w-28"
                />
              </div>
            ))}
            <div className="flex items-center justify-between border-t pt-3 text-sm">
              <span className="text-muted-foreground">合计</span>
              <Badge variant={totalWeight === 100 ? 'default' : 'destructive'}>{totalWeight} / 100</Badge>
            </div>
          </div>
          <DialogFooter>
            <Button variant="ghost" onClick={() => setWeightsOpen(false)}>取消</Button>
            <Button onClick={() => void saveWeights()} disabled={weightSaving}>{weightSaving ? '保存中…' : '保存权重'}</Button>
          </DialogFooter>
        </DialogContent>
      </Dialog>
    </div>
  );
}
