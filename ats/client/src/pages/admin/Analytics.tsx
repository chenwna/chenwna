import { useCallback, useEffect, useState } from 'react';
import { Settings2 } from 'lucide-react';
import { APPLICATION_STATUS_LABELS, ApplicationStatus, MATCH_WEIGHT_KEYS, MATCH_WEIGHT_LABELS } from '@shared/api.interface';
import { http, qs } from '@/lib/http';
import { getApiErrorMessage } from '@/lib/api-error';
import { PageHeader } from '@/components/common/PageHeader';
import { MetricCard } from '@/components/common/MetricCard';
import { Chart, axisCommon } from '@/components/common/Chart';
import { LoadingBlock } from '@/components/common/EmptyState';
import { Button } from '@/components/ui/button';
import { Card, CardContent, CardHeader, CardTitle } from '@/components/ui/card';
import { Input } from '@/components/ui/input';
import { Label } from '@/components/ui/label';
import { Dialog, DialogContent, DialogFooter, DialogHeader, DialogTitle } from '@/components/ui/dialog';
import { Select, SelectContent, SelectItem, SelectTrigger, SelectValue } from '@/components/ui/select';
import { toast } from 'sonner';

interface Overview {
  metrics: Record<string, number>;
  trend: { date: string; total: number }[];
  jobsTop: { name: string; total: number }[];
  companies: { name: string; total: number }[];
  channels: { name: string; total: number }[];
  education: { name: string; total: number }[];
  majors: { name: string; total: number }[];
  locations: { name: string; total: number }[];
  salaryBuckets: { bucket: string; total: number }[];
  skillsTop: { name: string; total: number }[];
  stageDurations: { to_status: string; avg_seconds: number; samples: number }[];
  funnel: { applied: number; screened: number; interviewed: number; offer: number; accepted: number; hired: number };
}

const pie = (data: { name: string; total: number }[]) => ({
  tooltip: { trigger: 'item' },
  legend: { bottom: 0, textStyle: { fontSize: 10, color: '#64748b' } },
  series: [{
    type: 'pie', radius: ['42%', '68%'], center: ['50%', '44%'],
    label: { fontSize: 10, color: '#475569' },
    data: data.map((d) => ({ name: d.name, value: Number(d.total) })),
  }],
});

const bar = (data: { name?: string; bucket?: string; total: number }[], horizontal = false) => {
  const categories = data.map((d) => d.name || d.bucket || '');
  const values = data.map((d) => Number(d.total));
  return {
    tooltip: { trigger: 'axis' },
    grid: { left: horizontal ? 88 : 36, right: 16, top: 12, bottom: 28 },
    xAxis: horizontal
      ? { type: 'value', ...axisCommon }
      : { type: 'category', data: categories, ...axisCommon, axisLabel: { ...axisCommon.axisLabel, interval: 0, rotate: categories.length > 6 ? 25 : 0 } },
    yAxis: horizontal
      ? { type: 'category', data: categories, ...axisCommon }
      : { type: 'value', ...axisCommon },
    series: [{ type: 'bar', data: values, barMaxWidth: 22, itemStyle: { color: '#1d4ed8', borderRadius: [4, 4, 0, 0] } }],
  };
};

export default function Analytics() {
  const [data, setData] = useState<Overview | null>(null);
  const [loading, setLoading] = useState(true);
  const [startDate, setStartDate] = useState(new Date(Date.now() - 29 * 86400000).toISOString().slice(0, 10));
  const [endDate, setEndDate] = useState(new Date().toISOString().slice(0, 10));
  const [companyId, setCompanyId] = useState('all');
  const [jobId, setJobId] = useState('all');
  const [companies, setCompanies] = useState<{ id: string; name: string }[]>([]);
  const [jobs, setJobs] = useState<{ id: string; title: string }[]>([]);
  const [weightsOpen, setWeightsOpen] = useState(false);
  const [weights, setWeights] = useState<Record<string, number>>({});
  const [saving, setSaving] = useState(false);

  useEffect(() => {
    http.get('/admin/companies', { params: { pageSize: 100 } }).then((r) => setCompanies(r.data.items || [])).catch(() => undefined);
    http.get('/admin/jobs', { params: { pageSize: 100 } }).then((r) => setJobs(r.data.items || [])).catch(() => undefined);
  }, []);

  const load = useCallback(async () => {
    setLoading(true);
    try {
      const res = await http.get(`/admin/analytics/overview?${qs({
        startDate, endDate,
        companyId: companyId === 'all' ? undefined : companyId,
        jobId: jobId === 'all' ? undefined : jobId,
      })}`);
      setData(res.data);
    } catch (err) {
      toast.error(getApiErrorMessage(err, '加载分析数据失败'));
    } finally {
      setLoading(false);
    }
  }, [startDate, endDate, companyId, jobId]);

  useEffect(() => { void load(); }, [load]);

  const openWeights = async () => {
    try {
      const res = await http.get('/admin/settings');
      setWeights(res.data.matchWeights || {});
      setWeightsOpen(true);
    } catch (err) {
      toast.error(getApiErrorMessage(err, '读取权重失败'));
    }
  };

  const saveWeights = async () => {
    setSaving(true);
    try {
      await http.put('/admin/settings', { matchWeights: weights });
      toast.success('匹配权重已保存并重算');
      setWeightsOpen(false);
      await load();
    } catch (err) {
      toast.error(getApiErrorMessage(err, '保存权重失败'));
    } finally {
      setSaving(false);
    }
  };

  return (
    <div className="space-y-4">
      <PageHeader
        title="数据分析"
        description="投递、初筛、面试、Offer 与录用全链路指标；口径按需求文档 3.8。"
        actions={<Button size="sm" variant="outline" onClick={() => void openWeights()}><Settings2 className="mr-1 h-4 w-4" />匹配权重</Button>}
      />

      <Card className="border-border/80 shadow-none">
        <CardContent className="grid gap-2 p-3 sm:grid-cols-5">
          <Input type="date" value={startDate} onChange={(e) => setStartDate(e.target.value)} />
          <Input type="date" value={endDate} onChange={(e) => setEndDate(e.target.value)} />
          <Select value={companyId} onValueChange={setCompanyId}>
            <SelectTrigger><SelectValue /></SelectTrigger>
            <SelectContent>
              <SelectItem value="all">全部公司</SelectItem>
              {companies.map((c) => <SelectItem key={c.id} value={c.id}>{c.name}</SelectItem>)}
            </SelectContent>
          </Select>
          <Select value={jobId} onValueChange={setJobId}>
            <SelectTrigger><SelectValue /></SelectTrigger>
            <SelectContent>
              <SelectItem value="all">全部职位</SelectItem>
              {jobs.map((j) => <SelectItem key={j.id} value={j.id}>{j.title}</SelectItem>)}
            </SelectContent>
          </Select>
          <Button variant="outline" onClick={() => void load()}>刷新</Button>
        </CardContent>
      </Card>

      {loading || !data ? <LoadingBlock /> : (
        <>
          <div className="grid gap-3 sm:grid-cols-2 xl:grid-cols-5">
            <MetricCard label="总投递" value={data.metrics.total} />
            <MetricCard label="今日新增" value={data.metrics.today} tone="amber" />
            <MetricCard label="简历上传率" value={`${data.metrics.resumeRate}%`} hint="有主简历 / 总投递" />
            <MetricCard label="初筛通过率" value={`${data.metrics.screeningPassRate}%`} tone="emerald" />
            <MetricCard label="面试转化率" value={`${data.metrics.interviewConversion}%`} />
            <MetricCard label="Offer 发放" value={data.metrics.offersSent} tone="amber" />
            <MetricCard label="Offer 录用率" value={`${data.metrics.offerAcceptRate}%`} tone="emerald" />
            <MetricCard label="放弃率" value={`${data.metrics.declineRate}%`} tone="rose" />
            <MetricCard label="已录用" value={data.metrics.hired} tone="emerald" />
            <MetricCard label="近 7 天新增" value={data.metrics.week} />
          </div>

          <div className="grid gap-4 xl:grid-cols-2">
            <Card className="border-border/80 shadow-none xl:col-span-2">
              <CardHeader className="pb-2"><CardTitle className="text-sm">投递趋势</CardTitle></CardHeader>
              <CardContent>
                <Chart height={260} option={{
                  tooltip: { trigger: 'axis' },
                  grid: { left: 36, right: 16, top: 12, bottom: 28 },
                  xAxis: { type: 'category', data: data.trend.map((t) => t.date.slice(5)), ...axisCommon, boundaryGap: false },
                  yAxis: { type: 'value', ...axisCommon },
                  series: [{ type: 'line', smooth: true, data: data.trend.map((t) => t.total), lineStyle: { color: '#1d4ed8' }, itemStyle: { color: '#1d4ed8' }, areaStyle: { color: 'rgba(29,78,216,0.12)' } }],
                }} />
              </CardContent>
            </Card>

            <Card className="border-border/80 shadow-none">
              <CardHeader className="pb-2"><CardTitle className="text-sm">职位 Top 10</CardTitle></CardHeader>
              <CardContent><Chart option={bar(data.jobsTop, true)} /></CardContent>
            </Card>
            <Card className="border-border/80 shadow-none">
              <CardHeader className="pb-2"><CardTitle className="text-sm">公司分布</CardTitle></CardHeader>
              <CardContent><Chart option={pie(data.companies)} /></CardContent>
            </Card>
            <Card className="border-border/80 shadow-none">
              <CardHeader className="pb-2"><CardTitle className="text-sm">渠道来源</CardTitle></CardHeader>
              <CardContent><Chart option={pie(data.channels)} /></CardContent>
            </Card>
            <Card className="border-border/80 shadow-none">
              <CardHeader className="pb-2"><CardTitle className="text-sm">学历分布</CardTitle></CardHeader>
              <CardContent><Chart option={bar(data.education)} /></CardContent>
            </Card>
            <Card className="border-border/80 shadow-none">
              <CardHeader className="pb-2"><CardTitle className="text-sm">专业 Top 10</CardTitle></CardHeader>
              <CardContent><Chart option={bar(data.majors, true)} /></CardContent>
            </Card>
            <Card className="border-border/80 shadow-none">
              <CardHeader className="pb-2"><CardTitle className="text-sm">薪资区间</CardTitle></CardHeader>
              <CardContent><Chart option={bar(data.salaryBuckets)} /></CardContent>
            </Card>
            <Card className="border-border/80 shadow-none">
              <CardHeader className="pb-2"><CardTitle className="text-sm">居住地 Top 10</CardTitle></CardHeader>
              <CardContent><Chart option={bar(data.locations, true)} /></CardContent>
            </Card>
            <Card className="border-border/80 shadow-none">
              <CardHeader className="pb-2"><CardTitle className="text-sm">技能热度</CardTitle></CardHeader>
              <CardContent><Chart option={bar(data.skillsTop, true)} /></CardContent>
            </Card>
            <Card className="border-border/80 shadow-none">
              <CardHeader className="pb-2"><CardTitle className="text-sm">各阶段平均处理时长（小时）</CardTitle></CardHeader>
              <CardContent>
                <Chart option={bar(data.stageDurations.map((d) => ({
                  name: APPLICATION_STATUS_LABELS[d.to_status as ApplicationStatus] || d.to_status,
                  total: Math.round(Number(d.avg_seconds) / 3600),
                })), true)} />
              </CardContent>
            </Card>
            <Card className="border-border/80 shadow-none">
              <CardHeader className="pb-2"><CardTitle className="text-sm">转化漏斗</CardTitle></CardHeader>
              <CardContent>
                <Chart option={{
                  tooltip: { trigger: 'axis' },
                  grid: { left: 60, right: 16, top: 12, bottom: 28 },
                  xAxis: { type: 'category', data: ['投递', '初筛通过', '进入面试', 'Offer', '已接受', '已录用'], ...axisCommon },
                  yAxis: { type: 'value', ...axisCommon },
                  series: [{
                    type: 'bar', barMaxWidth: 40,
                    data: [data.funnel.applied, data.funnel.screened, data.funnel.interviewed, data.funnel.offer, data.funnel.accepted, data.funnel.hired].map(Number),
                    itemStyle: { color: '#0f766e', borderRadius: [4, 4, 0, 0] },
                  }],
                }} />
              </CardContent>
            </Card>
          </div>
        </>
      )}

      <Dialog open={weightsOpen} onOpenChange={setWeightsOpen}>
        <DialogContent className="sm:max-w-md">
          <DialogHeader><DialogTitle>匹配权重配置</DialogTitle></DialogHeader>
          <div className="space-y-3">
            {MATCH_WEIGHT_KEYS.map((key) => (
              <div key={key}>
                <Label className="mb-1 flex justify-between text-xs">
                  <span>{MATCH_WEIGHT_LABELS[key]}</span>
                  <span className="text-muted-foreground">{weights[key] ?? 0}</span>
                </Label>
                <Input
                  type="number"
                  min={0}
                  max={100}
                  value={weights[key] ?? 0}
                  onChange={(e) => setWeights({ ...weights, [key]: Number(e.target.value) })}
                />
              </div>
            ))}
            <div className="text-[11px] text-muted-foreground">
              分项得分 = 匹配比例 × 权重；保存后会重算全部投递的匹配分。
            </div>
          </div>
          <DialogFooter>
            <Button variant="outline" onClick={() => setWeightsOpen(false)}>取消</Button>
            <Button disabled={saving} onClick={() => void saveWeights()}>{saving ? '保存中...' : '保存并重算'}</Button>
          </DialogFooter>
        </DialogContent>
      </Dialog>
    </div>
  );
}
