import { useCallback, useEffect, useMemo, useState } from 'react';
import { Link, useSearchParams } from 'react-router-dom';
import { Download, Filter, Search, ShieldCheck, X } from 'lucide-react';
import { toast } from 'sonner';

import { PageHeader } from '@/components/common/PageHeader';
import { Pagination } from '@/components/common/Pagination';
import { EmptyState } from '@/components/common/EmptyState';
import { LoadingBlock } from '@/components/common/EmptyState';
import { Badge } from '@/components/ui/badge';
import { Button } from '@/components/ui/button';
import { Card, CardContent } from '@/components/ui/card';
import { Checkbox } from '@/components/ui/checkbox';
import { Input } from '@/components/ui/input';
import { Label } from '@/components/ui/label';
import {
  Select,
  SelectContent,
  SelectItem,
  SelectTrigger,
  SelectValue,
} from '@/components/ui/select';
import {
  Table,
  TableBody,
  TableCell,
  TableHead,
  TableHeader,
  TableRow,
} from '@/components/ui/table';
import { Tabs, TabsList, TabsTrigger } from '@/components/ui/tabs';
import { http } from '@/lib/http';
import { getApiErrorMessage } from '@/lib/api-error';
import { downloadBlob, fmtDate, fmtDateTime } from '@/lib/format';
import { useAuth } from '@/lib/auth';
import {
  APPLICATION_STATUS_LABELS,
  EDUCATION_LEVELS,
  type ApplicationStatus,
  type Paginated,
} from '@shared/api.interface';

type AnyRecord = Record<string, any>;

const STATUS_TABS: Array<{ value: string; label: string }> = [
  { value: 'all', label: '全部' },
  { value: 'submitted', label: APPLICATION_STATUS_LABELS.submitted },
  { value: 'screening', label: APPLICATION_STATUS_LABELS.screening },
  { value: 'screening_passed', label: APPLICATION_STATUS_LABELS.screening_passed },
  { value: 'screening_failed', label: APPLICATION_STATUS_LABELS.screening_failed },
  { value: 'interview_scheduling', label: APPLICATION_STATUS_LABELS.interview_scheduling },
  { value: 'first_interview_passed', label: APPLICATION_STATUS_LABELS.first_interview_passed },
  { value: 'pending_hire', label: APPLICATION_STATUS_LABELS.pending_hire },
  { value: 'offer_sent', label: APPLICATION_STATUS_LABELS.offer_sent },
  { value: 'hired', label: APPLICATION_STATUS_LABELS.hired },
];

const statusVariant = (status?: string) => {
  if (!status) return 'outline' as const;
  if (['screening_failed', 'first_interview_failed', 'not_hired', 'candidate_withdrawn', 'closed'].includes(status)) {
    return 'destructive' as const;
  }
  if (['screening_passed', 'first_interview_passed', 'hired', 'offer_confirmed'].includes(status)) {
    return 'default' as const;
  }
  return 'secondary' as const;
};

const normalizeList = (raw: any, page: number, pageSize: number): Paginated<AnyRecord> => {
  if (Array.isArray(raw)) {
    return { items: raw, total: raw.length, page, pageSize };
  }
  const items = raw?.items ?? raw?.list ?? raw?.rows ?? raw?.data ?? [];
  const total = Number(raw?.total ?? raw?.totalCount ?? items.length ?? 0);
  return {
    items: Array.isArray(items) ? items : [],
    total,
    page: Number(raw?.page ?? page),
    pageSize: Number(raw?.pageSize ?? pageSize),
  };
};

export default function Applications() {
  const { can } = useAuth();
  const [searchParams] = useSearchParams();
  const [status, setStatus] = useState(searchParams.get('status') ?? 'all');
  const [keyword, setKeyword] = useState(searchParams.get('keyword') ?? '');
  const [keywordInput, setKeywordInput] = useState(keyword);
  const [jobId, setJobId] = useState('all');
  const [companyId, setCompanyId] = useState('all');
  const [educationLevel, setEducationLevel] = useState('all');
  const [startDate, setStartDate] = useState('');
  const [endDate, setEndDate] = useState('');
  const [page, setPage] = useState(1);
  const [pageSize] = useState(20);
  const [list, setList] = useState<Paginated<AnyRecord>>({ items: [], total: 0, page: 1, pageSize: 20 });
  const [loading, setLoading] = useState(true);
  const [selected, setSelected] = useState<Set<string>>(new Set());
  const [batchLoading, setBatchLoading] = useState(false);
  const [exporting, setExporting] = useState(false);
  const [companies, setCompanies] = useState<AnyRecord[]>([]);
  const [jobs, setJobs] = useState<AnyRecord[]>([]);

  const filters = useMemo(
    () => ({
      status: status === 'all' ? undefined : status,
      keyword: keyword || undefined,
      jobId: jobId === 'all' ? undefined : jobId,
      companyId: companyId === 'all' ? undefined : companyId,
      educationLevel: educationLevel === 'all' ? undefined : educationLevel,
      startDate: startDate || undefined,
      endDate: endDate || undefined,
    }),
    [status, keyword, jobId, companyId, educationLevel, startDate, endDate],
  );

  const load = useCallback(async () => {
    setLoading(true);
    try {
      const res = await http.get('/admin/applications', {
        params: { ...filters, page, pageSize },
      });
      setList(normalizeList(res.data, page, pageSize));
    } catch (error) {
      toast.error(getApiErrorMessage(error, '投递列表加载失败'));
      setList({ items: [], total: 0, page, pageSize });
    } finally {
      setLoading(false);
    }
  }, [filters, page, pageSize]);

  useEffect(() => {
    void load();
  }, [load]);

  useEffect(() => {
    setSelected(new Set());
  }, [status, keyword, jobId, companyId, educationLevel, startDate, endDate, page]);

  useEffect(() => {
    const fetchOptions = async () => {
      try {
        const [companyRes, jobRes] = await Promise.all([
          http.get('/admin/companies'),
          http.get('/admin/jobs'),
        ]);
        const companyList = Array.isArray(companyRes.data) ? companyRes.data : companyRes.data?.items ?? [];
        const jobList = Array.isArray(jobRes.data) ? jobRes.data : jobRes.data?.items ?? [];
        setCompanies(companyList);
        setJobs(jobList);
      } catch {
        // 筛选选项加载失败不阻断列表
      }
    };
    void fetchOptions();
  }, []);

  const visibleJobs = useMemo(
    () => (companyId === 'all' ? jobs : jobs.filter((job) => job.companyId === companyId || job.company_id === companyId)),
    [jobs, companyId],
  );

  const allVisibleSelected =
    list.items.length > 0 && list.items.every((item) => selected.has(String(item.id)));
  const someSelected = selected.size > 0;

  const toggleAll = () => {
    const next = new Set(selected);
    if (allVisibleSelected) {
      list.items.forEach((item) => next.delete(String(item.id)));
    } else {
      list.items.forEach((item) => next.add(String(item.id)));
    }
    setSelected(next);
  };

  const toggleOne = (id: string) => {
    const next = new Set(selected);
    if (next.has(id)) next.delete(id);
    else next.add(id);
    setSelected(next);
  };

  const handleSearch = () => {
    setPage(1);
    setKeyword(keywordInput.trim());
  };

  const resetFilters = () => {
    setKeyword('');
    setKeywordInput('');
    setStatus('all');
    setJobId('all');
    setCompanyId('all');
    setEducationLevel('all');
    setStartDate('');
    setEndDate('');
    setPage(1);
  };

  const batchScreen = async (result: 'pass' | 'fail') => {
    if (selected.size === 0) {
      toast.warning('请先勾选需要初筛的投递');
      return;
    }
    setBatchLoading(true);
    try {
      await http.post('/admin/applications/batch-screen', {
        ids: Array.from(selected),
        result,
      });
      toast.success(`已批量标记初筛${result === 'pass' ? '通过' : '未通过'} ${selected.size} 条`);
      setSelected(new Set());
      await load();
    } catch (error) {
      toast.error(getApiErrorMessage(error, '批量初筛失败'));
    } finally {
      setBatchLoading(false);
    }
  };

  const exportCsv = async () => {
    setExporting(true);
    try {
      const res = await http.post('/admin/applications/export', { filters }, { responseType: 'blob' });
      downloadBlob(res.data, `applications-${Date.now()}.csv`);
      toast.success('导出文件已生成，正在下载');
    } catch (error) {
      toast.error(getApiErrorMessage(error, '导出失败'));
    } finally {
      setExporting(false);
    }
  };

  return (
    <div className="space-y-5">
      <PageHeader
        title="投递管理"
        description="查看候选人投递、执行初筛并导出数据；列表默认脱敏展示"
        actions={
          can('application.export') ? (
            <Button variant="outline" onClick={() => void exportCsv()} disabled={exporting}>
              <Download className="size-4" />
              {exporting ? '导出中…' : '导出 CSV'}
            </Button>
          ) : null
        }
      />

      <Tabs
        value={status}
        onValueChange={(value) => {
          setStatus(value);
          setPage(1);
        }}
      >
        <TabsList className="h-auto flex-wrap justify-start">
          {STATUS_TABS.map((tab) => (
            <TabsTrigger key={tab.value} value={tab.value}>
              {tab.label}
            </TabsTrigger>
          ))}
        </TabsList>
      </Tabs>

      <Card>
        <CardContent className="space-y-4 p-4">
          <div className="flex flex-wrap items-end gap-3">
            <div className="min-w-52 flex-1 space-y-1.5">
              <Label htmlFor="keyword">关键词</Label>
              <div className="flex gap-2">
                <Input
                  id="keyword"
                  placeholder="投递编号 / 姓名 / 手机号"
                  value={keywordInput}
                  onChange={(event) => setKeywordInput(event.target.value)}
                  onKeyDown={(event) => {
                    if (event.key === 'Enter') handleSearch();
                  }}
                />
                <Button variant="secondary" onClick={handleSearch}>
                  <Search className="size-4" /> 搜索
                </Button>
              </div>
            </div>
            <div className="w-44 space-y-1.5">
              <Label>公司</Label>
              <Select
                value={companyId}
                onValueChange={(value) => {
                  setCompanyId(value);
                  setJobId('all');
                  setPage(1);
                }}
              >
                <SelectTrigger className="w-full">
                  <SelectValue placeholder="全部公司" />
                </SelectTrigger>
                <SelectContent>
                  <SelectItem value="all">全部公司</SelectItem>
                  {companies.map((company) => (
                    <SelectItem key={company.id} value={company.id}>
                      {company.name}
                    </SelectItem>
                  ))}
                </SelectContent>
              </Select>
            </div>
            <div className="w-44 space-y-1.5">
              <Label>职位</Label>
              <Select value={jobId} onValueChange={(value) => { setJobId(value); setPage(1); }}>
                <SelectTrigger className="w-full">
                  <SelectValue placeholder="全部职位" />
                </SelectTrigger>
                <SelectContent>
                  <SelectItem value="all">全部职位</SelectItem>
                  {visibleJobs.map((job) => (
                    <SelectItem key={job.id} value={job.id}>
                      {job.title}
                    </SelectItem>
                  ))}
                </SelectContent>
              </Select>
            </div>
            <div className="w-36 space-y-1.5">
              <Label>学历</Label>
              <Select value={educationLevel} onValueChange={(value) => { setEducationLevel(value); setPage(1); }}>
                <SelectTrigger className="w-full">
                  <SelectValue placeholder="全部学历" />
                </SelectTrigger>
                <SelectContent>
                  <SelectItem value="all">全部学历</SelectItem>
                  {EDUCATION_LEVELS.map((level) => (
                    <SelectItem key={level} value={level}>
                      {level}
                    </SelectItem>
                  ))}
                </SelectContent>
              </Select>
            </div>
            <div className="w-36 space-y-1.5">
              <Label>投递开始</Label>
              <Input type="date" value={startDate} onChange={(event) => { setStartDate(event.target.value); setPage(1); }} />
            </div>
            <div className="w-36 space-y-1.5">
              <Label>投递结束</Label>
              <Input type="date" value={endDate} onChange={(event) => { setEndDate(event.target.value); setPage(1); }} />
            </div>
            <Button variant="ghost" onClick={resetFilters}>
              <X className="size-4" /> 重置
            </Button>
          </div>

          {someSelected && (
            <div className="flex flex-wrap items-center justify-between gap-3 rounded-lg border border-primary/20 bg-primary/5 px-4 py-3">
              <span className="flex items-center gap-2 text-sm">
                <ShieldCheck className="size-4 text-primary" />
                已选择 <strong>{selected.size}</strong> 条投递
              </span>
              <div className="flex gap-2">
                <Button size="sm" disabled={batchLoading || !can('application.screen')} onClick={() => void batchScreen('pass')}>
                  批量初筛通过
                </Button>
                <Button
                  size="sm"
                  variant="outline"
                  disabled={batchLoading || !can('application.screen')}
                  onClick={() => void batchScreen('fail')}
                >
                  批量初筛未通过
                </Button>
                <Button size="sm" variant="ghost" onClick={() => setSelected(new Set())}>
                  取消选择
                </Button>
              </div>
            </div>
          )}

          {loading ? (
            <LoadingBlock />
          ) : list.items.length === 0 ? (
            <EmptyState
              title="暂无投递记录"
              description="调整筛选条件，或先生成投递链接邀请候选人投递"
              action={
                <Button variant="outline" asChild>
                  <Link to="/admin/links">前往投递链接</Link>
                </Button>
              }
            />
          ) : (
            <>
              <Table>
                <TableHeader>
                  <TableRow>
                    <TableHead className="w-10">
                      <Checkbox checked={allVisibleSelected} onCheckedChange={toggleAll} aria-label="全选" />
                    </TableHead>
                    <TableHead>投递编号</TableHead>
                    <TableHead>候选人</TableHead>
                    <TableHead>应聘职位</TableHead>
                    <TableHead>公司</TableHead>
                    <TableHead>学历 / 院校</TableHead>
                    <TableHead>匹配分</TableHead>
                    <TableHead>状态</TableHead>
                    <TableHead>投递时间</TableHead>
                    <TableHead className="text-right">操作</TableHead>
                  </TableRow>
                </TableHeader>
                <TableBody>
                  {list.items.map((item) => {
                    const id = String(item.id);
                    const candidate = item.candidate ?? item;
                    return (
                      <TableRow key={id} data-state={selected.has(id) ? 'selected' : undefined}>
                        <TableCell>
                          <Checkbox
                            checked={selected.has(id)}
                            onCheckedChange={() => toggleOne(id)}
                            aria-label={`选择 ${item.applicationNo ?? id}`}
                          />
                        </TableCell>
                        <TableCell className="font-mono text-xs">{item.applicationNo ?? '-'}</TableCell>
                        <TableCell>
                          <div className="font-medium">{candidate.name ?? item.candidateName ?? '-'}</div>
                          <div className="text-xs text-muted-foreground">
                            {[
                              item.gender ?? candidate.gender,
                              (item.age ?? candidate.age) ? `${item.age ?? candidate.age}岁` : '',
                            ]
                              .filter(Boolean)
                              .join(' · ') || '—'}
                          </div>
                        </TableCell>
                        <TableCell>{item.jobTitle ?? item.job?.title ?? '-'}</TableCell>
                        <TableCell>{item.companyName ?? item.company?.name ?? '-'}</TableCell>
                        <TableCell>
                          <div>{item.educationLevel ?? candidate.educationLevel ?? '-'}</div>
                          <div className="text-xs text-muted-foreground">{item.school ?? candidate.school ?? '-'}</div>
                        </TableCell>
                        <TableCell>
                          {typeof item.matchScore === 'number' ? (
                            <Badge variant="outline" className="font-mono">{item.matchScore}</Badge>
                          ) : (
                            <span className="text-muted-foreground">—</span>
                          )}
                        </TableCell>
                        <TableCell>
                          <Badge variant={statusVariant(item.status)}>
                            {APPLICATION_STATUS_LABELS[item.status as ApplicationStatus] ?? item.status ?? '-'}
                          </Badge>
                        </TableCell>
                        <TableCell className="text-muted-foreground">
                          {fmtDateTime(item.submittedAt ?? item.createdAt)}
                        </TableCell>
                        <TableCell className="text-right">
                          <Button variant="ghost" size="sm" asChild>
                            <Link to={`/admin/applications/${id}`}>详情</Link>
                          </Button>
                        </TableCell>
                      </TableRow>
                    );
                  })}
                </TableBody>
              </Table>

              <div className="flex flex-wrap items-center justify-between gap-3 pt-2">
                <p className="text-xs text-muted-foreground">
                  共 {list.total} 条 · 第 {list.page} 页 · 筛选起止 {startDate ? fmtDate(startDate) : '不限'} ~ {endDate ? fmtDate(endDate) : '不限'}
                </p>
                <Pagination
                  page={list.page}
                  pageSize={list.pageSize}
                  total={list.total}
                  onPageChange={(next) => setPage(next)}
                />
              </div>
            </>
          )}
        </CardContent>
      </Card>

      <p className="flex items-center gap-2 text-xs text-muted-foreground">
        <Filter className="size-3.5" /> 列表字段按脱敏策略展示，敏感明文需在详情页申请查看权限。
      </p>
    </div>
  );
}
