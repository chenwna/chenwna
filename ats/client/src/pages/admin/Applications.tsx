import { useCallback, useEffect, useMemo, useState } from 'react';
import { useNavigate, useSearchParams } from 'react-router-dom';
import { Download, Eye, Filter, Search } from 'lucide-react';
import { useAuth } from '@/lib/auth';
import { http, qs } from '@/lib/http';
import { getApiErrorMessage } from '@/lib/api-error';
import { downloadBlob, fmtDateTime } from '@/lib/format';
import { PageHeader } from '@/components/common/PageHeader';
import { Pagination } from '@/components/common/Pagination';
import { StatusBadge } from '@/components/common/StatusBadge';
import { EmptyState, LoadingBlock } from '@/components/common/EmptyState';
import { Button } from '@/components/ui/button';
import { Input } from '@/components/ui/input';
import { Card, CardContent } from '@/components/ui/card';
import { Checkbox } from '@/components/ui/checkbox';
import { Select, SelectContent, SelectItem, SelectTrigger, SelectValue } from '@/components/ui/select';
import { Table, TableBody, TableCell, TableHead, TableHeader, TableRow } from '@/components/ui/table';
import { toast } from 'sonner';

interface AppRow {
  id: string;
  application_no: string;
  status: string;
  status_label: string;
  submitted_at: string;
  match_score: number | null;
  source_channel: string | null;
  campaign: string | null;
  is_supplement: number;
  candidate_name: string;
  phone: string;
  email: string;
  education_level: string | null;
  city: string | null;
  gender: string | null;
  age: number | null;
  job_title: string;
  company_name: string;
  has_resume: number;
}

const STATUS_TABS = [
  { value: 'all', label: '全部' },
  { value: 'submitted', label: '已投递' },
  { value: 'screening', label: '初筛中' },
  { value: 'screening_passed', label: '初筛通过' },
  { value: 'screening_failed', label: '初筛未通过' },
  { value: 'interview_scheduling', label: '面试中' },
  { value: 'pending_hire', label: '待录用' },
  { value: 'offer_sent', label: 'Offer 已发' },
  { value: 'hired', label: '已录用' },
];

export default function Applications() {
  const { can } = useAuth();
  const navigate = useNavigate();
  const [searchParams] = useSearchParams();
  const [status, setStatus] = useState(searchParams.get('status') || 'all');
  const [keyword, setKeyword] = useState('');
  const [search, setSearch] = useState('');
  const [jobId, setJobId] = useState('all');
  const [companyId, setCompanyId] = useState('all');
  const [educationLevel, setEducationLevel] = useState('all');
  const [startDate, setStartDate] = useState('');
  const [endDate, setEndDate] = useState('');
  const [page, setPage] = useState(1);
  const [rows, setRows] = useState<AppRow[]>([]);
  const [total, setTotal] = useState(0);
  const [loading, setLoading] = useState(true);
  const [selected, setSelected] = useState<Set<string>>(new Set());
  const [jobs, setJobs] = useState<{ id: string; title: string }[]>([]);
  const [companies, setCompanies] = useState<{ id: string; name: string }[]>([]);
  const pageSize = 20;

  useEffect(() => {
    http.get('/admin/jobs', { params: { pageSize: 100 } }).then((res) => setJobs(res.data.items || [])).catch(() => undefined);
    http.get('/admin/companies', { params: { pageSize: 100 } }).then((res) => setCompanies(res.data.items || [])).catch(() => undefined);
  }, []);

  const params = useMemo(() => ({
    status: status === 'all' ? undefined : status,
    keyword: search || undefined,
    jobId: jobId === 'all' ? undefined : jobId,
    companyId: companyId === 'all' ? undefined : companyId,
    educationLevel: educationLevel === 'all' ? undefined : educationLevel,
    startDate: startDate || undefined,
    endDate: endDate || undefined,
    page,
    pageSize,
  }), [status, search, jobId, companyId, educationLevel, startDate, endDate, page]);

  const load = useCallback(async () => {
    setLoading(true);
    try {
      const res = await http.get(`/admin/applications?${qs(params)}`);
      setRows(res.data.items || []);
      setTotal(res.data.total || 0);
    } catch (err) {
      toast.error(getApiErrorMessage(err, '加载投递失败'));
      setRows([]);
      setTotal(0);
    } finally {
      setLoading(false);
    }
  }, [params]);

  useEffect(() => { void load(); }, [load]);

  const toggle = (id: string) => {
    setSelected((prev) => {
      const next = new Set(prev);
      if (next.has(id)) next.delete(id);
      else next.add(id);
      return next;
    });
  };

  const batch = async (result: 'pass' | 'fail') => {
    if (!selected.size) { toast.error('请先选择投递'); return; }
    if (!window.confirm(`确认对已选的 ${selected.size} 条投递执行「${result === 'pass' ? '初筛通过' : '初筛未通过'}」？`)) return;
    try {
      const res = await http.post('/admin/applications/batch-screen', { ids: [...selected], result });
      toast.success(`处理完成：成功 ${res.data.success} 条，失败 ${res.data.failed} 条`);
      setSelected(new Set());
      await load();
    } catch (err) {
      toast.error(getApiErrorMessage(err, '批量初筛失败'));
    }
  };

  const exportCsv = async () => {
    try {
      const res = await http.post('/admin/applications/export', { filters: params }, { responseType: 'blob' });
      downloadBlob(res.data, `ats-applications-${Date.now()}.csv`);
      toast.success('导出已开始，记录已写入导出日志');
    } catch (err) {
      toast.error(getApiErrorMessage(err, '导出失败'));
    }
  };

  return (
    <div className="space-y-4">
      <PageHeader
        title="投递管理"
        description="筛选、脱敏查看、批量初筛与导出；点击行进入候选人详情。"
        actions={
          <>
            {can('application.screen') ? (
              <>
                <Button size="sm" variant="outline" disabled={!selected.size} onClick={() => void batch('pass')}>批量通过</Button>
                <Button size="sm" variant="outline" disabled={!selected.size} onClick={() => void batch('fail')}>批量未通过</Button>
              </>
            ) : null}
            {can('application.export') ? (
              <Button size="sm" variant="outline" onClick={() => void exportCsv()}><Download className="mr-1 h-4 w-4" />导出 CSV</Button>
            ) : null}
          </>
        }
      />

      <div className="flex gap-1 overflow-x-auto border-b border-border pb-1">
        {STATUS_TABS.map((tab) => (
          <button
            key={tab.value}
            className={`whitespace-nowrap rounded-md px-3 py-1.5 text-xs ${status === tab.value ? 'bg-primary/10 font-medium text-primary' : 'text-muted-foreground hover:bg-slate-100'}`}
            onClick={() => { setStatus(tab.value); setPage(1); }}
          >
            {tab.label}
          </button>
        ))}
      </div>

      <Card className="border-border/80 shadow-none">
        <CardContent className="space-y-3 p-3">
          <div className="grid gap-2 md:grid-cols-4">
            <div className="relative md:col-span-2">
              <Search className="pointer-events-none absolute left-3 top-1/2 h-4 w-4 -translate-y-1/2 text-muted-foreground" />
              <Input
                className="pl-9"
                placeholder="姓名 / 手机 / 邮箱 / 投递编号 / 职位"
                value={keyword}
                onChange={(e) => setKeyword(e.target.value)}
                onKeyDown={(e) => { if (e.key === 'Enter') { setSearch(keyword); setPage(1); } }}
              />
            </div>
            <Select value={jobId} onValueChange={(v) => { setJobId(v); setPage(1); }}>
              <SelectTrigger><SelectValue placeholder="全部职位" /></SelectTrigger>
              <SelectContent>
                <SelectItem value="all">全部职位</SelectItem>
                {jobs.map((j) => <SelectItem key={j.id} value={j.id}>{j.title}</SelectItem>)}
              </SelectContent>
            </Select>
            <Select value={companyId} onValueChange={(v) => { setCompanyId(v); setPage(1); }}>
              <SelectTrigger><SelectValue placeholder="全部公司" /></SelectTrigger>
              <SelectContent>
                <SelectItem value="all">全部公司</SelectItem>
                {companies.map((c) => <SelectItem key={c.id} value={c.id}>{c.name}</SelectItem>)}
              </SelectContent>
            </Select>
            <Select value={educationLevel} onValueChange={(v) => { setEducationLevel(v); setPage(1); }}>
              <SelectTrigger><SelectValue placeholder="全部学历" /></SelectTrigger>
              <SelectContent>
                <SelectItem value="all">全部学历</SelectItem>
                {['大专', '本科', '硕士', '博士'].map((e) => <SelectItem key={e} value={e}>{e}</SelectItem>)}
              </SelectContent>
            </Select>
            <Input type="date" value={startDate} onChange={(e) => { setStartDate(e.target.value); setPage(1); }} />
            <Input type="date" value={endDate} onChange={(e) => { setEndDate(e.target.value); setPage(1); }} />
            <Button variant="outline" onClick={() => { setSearch(keyword); setPage(1); }}>
              <Search className="mr-1 h-4 w-4" />筛选
            </Button>
          </div>

          {loading ? <LoadingBlock /> : rows.length === 0 ? <EmptyState title="暂无投递" description="调整筛选条件，或先生成投递链接邀请候选人投递。" /> : (
            <>
              <div className="overflow-x-auto rounded-lg border border-border">
                <Table>
                  <TableHeader>
                    <TableRow>
                      <TableHead className="w-10" />
                      <TableHead>候选人</TableHead>
                      <TableHead>职位 / 公司</TableHead>
                      <TableHead>状态</TableHead>
                      <TableHead>匹配分</TableHead>
                      <TableHead>简历</TableHead>
                      <TableHead>来源</TableHead>
                      <TableHead>投递时间</TableHead>
                      <TableHead className="w-16" />
                    </TableRow>
                  </TableHeader>
                  <TableBody>
                    {rows.map((row) => (
                      <TableRow key={row.id} className="cursor-pointer" onClick={() => navigate(`/admin/applications/${row.id}`)}>
                        <TableCell onClick={(e) => e.stopPropagation()}>
                          <Checkbox checked={selected.has(row.id)} onCheckedChange={() => toggle(row.id)} />
                        </TableCell>
                        <TableCell>
                          <div className="text-sm font-medium">{row.candidate_name}{row.is_supplement ? <span className="ml-1 rounded bg-amber-50 px-1 text-[10px] text-amber-700">补充</span> : null}</div>
                          <div className="text-[11px] text-muted-foreground">{row.phone} · {row.email}</div>
                        </TableCell>
                        <TableCell>
                          <div className="text-sm">{row.job_title}</div>
                          <div className="text-[11px] text-muted-foreground">{row.company_name}</div>
                        </TableCell>
                        <TableCell><StatusBadge value={row.status} label={row.status_label} /></TableCell>
                        <TableCell>
                          <span className="text-sm font-semibold tabular-nums">{row.match_score ?? '-'}</span>
                        </TableCell>
                        <TableCell>
                          {row.has_resume ? <span className="rounded bg-emerald-50 px-1.5 py-0.5 text-[11px] text-emerald-700">已上传</span> : <span className="text-[11px] text-muted-foreground">未上传</span>}
                        </TableCell>
                        <TableCell className="text-xs text-muted-foreground">{row.source_channel || '-'}</TableCell>
                        <TableCell className="text-xs text-muted-foreground">{fmtDateTime(row.submitted_at)}</TableCell>
                        <TableCell>
                          <Button size="sm" variant="ghost" onClick={(e) => { e.stopPropagation(); navigate(`/admin/applications/${row.id}`); }}>
                            <Eye className="h-4 w-4" />
                          </Button>
                        </TableCell>
                      </TableRow>
                    ))}
                  </TableBody>
                </Table>
              </div>
              <Pagination page={page} pageSize={pageSize} total={total} onChange={setPage} />
            </>
          )}
        </CardContent>
      </Card>

      <div className="flex items-center gap-1 text-[11px] text-muted-foreground">
        <Filter className="h-3.5 w-3.5" /> 列表默认脱敏；查看明文需敏感字段权限并写入审计。
      </div>
    </div>
  );
}
