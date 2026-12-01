import { useCallback, useEffect, useMemo, useState } from 'react';
import { BriefcaseBusiness, Pencil, Plus, Search, Trash2 } from 'lucide-react';
import { toast } from 'sonner';

import { PageHeader } from '@/components/common/PageHeader';
import { EmptyState } from '@/components/common/EmptyState';
import { LoadingBlock } from '@/components/common/EmptyState';
import { Badge } from '@/components/ui/badge';
import { Button } from '@/components/ui/button';
import { Card, CardContent } from '@/components/ui/card';
import { Checkbox } from '@/components/ui/checkbox';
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
import {
  Table,
  TableBody,
  TableCell,
  TableHead,
  TableHeader,
  TableRow,
} from '@/components/ui/table';
import { Textarea } from '@/components/ui/textarea';
import { http } from '@/lib/http';
import { getApiErrorMessage } from '@/lib/api-error';
import { fmtDateTime, fmtMoney } from '@/lib/format';
import { useAuth } from '@/lib/auth';
import { JOB_STATUSES, JOB_STATUS_LABELS, type JobStatus } from '@shared/api.interface';

type AnyRecord = Record<string, any>;

const normalizeList = (raw: any): AnyRecord[] => {
  if (Array.isArray(raw)) return raw;
  const items = raw?.items ?? raw?.list ?? raw?.rows ?? raw?.data ?? [];
  return Array.isArray(items) ? items : [];
};

const blank = {
  title: '',
  companyId: '',
  categoryId: '',
  location: '',
  salaryMin: '',
  salaryMax: '',
  headcount: '1',
  status: 'draft' as JobStatus,
  description: '',
  requirements: '',
  skillIds: [] as string[],
};

const statusVariant = (status: string) => {
  if (status === 'open') return 'default' as const;
  if (status === 'paused') return 'secondary' as const;
  if (status === 'closed') return 'destructive' as const;
  return 'outline' as const;
};

export default function Jobs() {
  const { can } = useAuth();
  const [items, setItems] = useState<AnyRecord[]>([]);
  const [companies, setCompanies] = useState<AnyRecord[]>([]);
  const [categories, setCategories] = useState<AnyRecord[]>([]);
  const [skills, setSkills] = useState<AnyRecord[]>([]);
  const [loading, setLoading] = useState(true);
  const [keyword, setKeyword] = useState('');
  const [companyFilter, setCompanyFilter] = useState('all');
  const [statusFilter, setStatusFilter] = useState('all');
  const [open, setOpen] = useState(false);
  const [editing, setEditing] = useState<AnyRecord | null>(null);
  const [form, setForm] = useState(blank);
  const [saving, setSaving] = useState(false);
  const [formLoading, setFormLoading] = useState(false);

  const load = useCallback(async () => {
    setLoading(true);
    try {
      const res = await http.get('/admin/jobs');
      setItems(normalizeList(res.data));
    } catch (error) {
      toast.error(getApiErrorMessage(error, '职位列表加载失败'));
      setItems([]);
    } finally {
      setLoading(false);
    }
  }, []);

  useEffect(() => {
    void load();
  }, [load]);

  useEffect(() => {
    const fetchOptions = async () => {
      try {
        const [companyRes, categoryRes, skillRes] = await Promise.all([
          http.get('/admin/companies'),
          http.get('/admin/job-categories'),
          http.get('/admin/skills'),
        ]);
        setCompanies(normalizeList(companyRes.data));
        setCategories(normalizeList(categoryRes.data));
        setSkills(normalizeList(skillRes.data).filter((skill) => (skill.status ?? 'active') === 'active'));
      } catch {
        // ignore
      }
    };
    void fetchOptions();
  }, []);

  const filtered = useMemo(
    () =>
      items.filter((item) => {
        const matchedKeyword = !keyword || String(item.title ?? '').toLowerCase().includes(keyword.toLowerCase());
        const matchedCompany = companyFilter === 'all' || item.companyId === companyFilter;
        const matchedStatus = statusFilter === 'all' || (item.status ?? 'draft') === statusFilter;
        return matchedKeyword && matchedCompany && matchedStatus;
      }),
    [items, keyword, companyFilter, statusFilter],
  );

  const companyName = (id?: string) => companies.find((company) => company.id === id)?.name ?? '—';
  const categoryName = (id?: string) => categories.find((category) => category.id === id)?.name ?? '—';
  const skillNames = (job: AnyRecord): string[] => {
    if (Array.isArray(job.skillNames)) return job.skillNames;
    const ids: string[] = Array.isArray(job.skillIds) ? job.skillIds : [];
    return ids.map((id) => skills.find((skill) => skill.id === id)?.name ?? id);
  };

  const openCreate = () => {
    setEditing(null);
    setForm(blank);
    setOpen(true);
  };

  const openEdit = async (item: AnyRecord) => {
    setEditing(item);
    setOpen(true);
    setFormLoading(true);
    try {
      const res = await http.get(`/admin/jobs/${item.id}`);
      const job = res.data?.job ?? res.data ?? item;
      setForm({
        title: job.title ?? '',
        companyId: job.companyId ?? '',
        categoryId: job.categoryId ?? '',
        location: job.location ?? '',
        salaryMin: job.salaryMin != null ? String(job.salaryMin) : '',
        salaryMax: job.salaryMax != null ? String(job.salaryMax) : '',
        headcount: String(job.headcount ?? 1),
        status: (job.status ?? 'draft') as JobStatus,
        description: job.description ?? '',
        requirements: job.requirements ?? '',
        skillIds: Array.isArray(job.skillIds) ? job.skillIds : Array.isArray(job.skills) ? job.skills.map((skill: any) => skill.id ?? skill) : [],
      });
    } catch (error) {
      toast.error(getApiErrorMessage(error, '职位详情加载失败'));
    } finally {
      setFormLoading(false);
    }
  };

  const toggleSkill = (skillId: string) => {
    setForm((prev) => ({
      ...prev,
      skillIds: prev.skillIds.includes(skillId)
        ? prev.skillIds.filter((id) => id !== skillId)
        : [...prev.skillIds, skillId],
    }));
  };

  const submit = async () => {
    if (!form.title.trim() || !form.companyId) {
      toast.warning('请填写职位名称并选择公司');
      return;
    }
    setSaving(true);
    try {
      const payload = {
        title: form.title.trim(),
        companyId: form.companyId,
        categoryId: form.categoryId || undefined,
        location: form.location || undefined,
        salaryMin: form.salaryMin ? Number(form.salaryMin) : undefined,
        salaryMax: form.salaryMax ? Number(form.salaryMax) : undefined,
        headcount: Number(form.headcount) || 1,
        status: form.status,
        description: form.description || undefined,
        requirements: form.requirements || undefined,
        skillIds: form.skillIds,
      };
      if (editing) await http.patch(`/admin/jobs/${editing.id}`, payload);
      else await http.post('/admin/jobs', payload);
      toast.success(editing ? '职位已更新' : '职位已创建');
      setOpen(false);
      await load();
    } catch (error) {
      toast.error(getApiErrorMessage(error, '保存失败'));
    } finally {
      setSaving(false);
    }
  };

  const remove = async (item: AnyRecord) => {
    if (!window.confirm(`确认删除职位「${item.title}」？已有投递或链接时系统会阻止删除。`)) return;
    try {
      await http.delete(`/admin/jobs/${item.id}`);
      toast.success('职位已删除');
      await load();
    } catch (error) {
      toast.error(getApiErrorMessage(error, '删除失败：该职位可能仍有关联投递或链接'));
    }
  };

  return (
    <div className="space-y-5">
      <PageHeader
        title="职位管理"
        description="维护在招职位、薪资范围与技能要求"
        actions={can('job.manage') ? <Button onClick={openCreate}><Plus className="size-4" /> 新增职位</Button> : null}
      />

      <Card>
        <CardContent className="space-y-4 p-4">
          <div className="flex flex-wrap items-end gap-3">
            <div className="min-w-56 flex-1 space-y-1.5">
              <Label>搜索职位</Label>
              <div className="relative">
                <Search className="absolute left-3 top-1/2 size-4 -translate-y-1/2 text-muted-foreground" />
                <Input className="pl-9" value={keyword} onChange={(event) => setKeyword(event.target.value)} placeholder="职位名称" />
              </div>
            </div>
            <div className="w-44 space-y-1.5">
              <Label>公司</Label>
              <Select value={companyFilter} onValueChange={setCompanyFilter}>
                <SelectTrigger className="w-full"><SelectValue /></SelectTrigger>
                <SelectContent>
                  <SelectItem value="all">全部公司</SelectItem>
                  {companies.map((company) => <SelectItem key={company.id} value={company.id}>{company.name}</SelectItem>)}
                </SelectContent>
              </Select>
            </div>
            <div className="w-36 space-y-1.5">
              <Label>状态</Label>
              <Select value={statusFilter} onValueChange={setStatusFilter}>
                <SelectTrigger className="w-full"><SelectValue /></SelectTrigger>
                <SelectContent>
                  <SelectItem value="all">全部</SelectItem>
                  {JOB_STATUSES.map((status) => <SelectItem key={status} value={status}>{JOB_STATUS_LABELS[status]}</SelectItem>)}
                </SelectContent>
              </Select>
            </div>
          </div>

          {loading ? (
            <LoadingBlock />
          ) : filtered.length === 0 ? (
            <EmptyState
              title="暂无职位"
              description="创建职位后可生成投递链接开始招聘"
              action={can('job.manage') ? <Button variant="outline" onClick={openCreate}>新增职位</Button> : null}
            />
          ) : (
            <Table>
              <TableHeader>
                <TableRow>
                  <TableHead>职位名称</TableHead>
                  <TableHead>公司</TableHead>
                  <TableHead>分类</TableHead>
                  <TableHead>工作地点</TableHead>
                  <TableHead>薪资范围</TableHead>
                  <TableHead>招聘人数</TableHead>
                  <TableHead>技能要求</TableHead>
                  <TableHead>状态</TableHead>
                  <TableHead>更新时间</TableHead>
                  <TableHead className="text-right">操作</TableHead>
                </TableRow>
              </TableHeader>
              <TableBody>
                {filtered.map((job) => (
                  <TableRow key={job.id}>
                    <TableCell>
                      <div className="flex items-center gap-2 font-medium">
                        <BriefcaseBusiness className="size-4 text-muted-foreground" />
                        {job.title}
                      </div>
                    </TableCell>
                    <TableCell>{job.companyName ?? companyName(job.companyId)}</TableCell>
                    <TableCell>{job.categoryName ?? categoryName(job.categoryId)}</TableCell>
                    <TableCell>{job.location || '—'}</TableCell>
                    <TableCell>
                      {job.salaryMin || job.salaryMax
                        ? `${fmtMoney(job.salaryMin ?? 0)} - ${fmtMoney(job.salaryMax ?? 0)}`
                        : '面议'}
                    </TableCell>
                    <TableCell>{job.headcount ?? 1}</TableCell>
                    <TableCell>
                      <div className="flex max-w-56 flex-wrap gap-1">
                        {(job.skillNames ?? skillNames(job)).slice(0, 3).map((name: string) => (
                          <Badge key={name} variant="outline" className="font-normal">{name}</Badge>
                        ))}
                        {(job.skillNames ?? skillNames(job)).length > 3 && (
                          <Badge variant="secondary">+{(job.skillNames ?? skillNames(job)).length - 3}</Badge>
                        )}
                      </div>
                    </TableCell>
                    <TableCell>
                      <Badge variant={statusVariant(job.status ?? 'draft')}>{JOB_STATUS_LABELS[(job.status ?? 'draft') as JobStatus] ?? job.status}</Badge>
                    </TableCell>
                    <TableCell className="text-muted-foreground">{fmtDateTime(job.updatedAt)}</TableCell>
                    <TableCell>
                      <div className="flex justify-end gap-1">
                        <Button variant="ghost" size="sm" disabled={!can('job.manage')} onClick={() => void openEdit(job)}>
                          <Pencil className="size-4" />
                        </Button>
                        <Button variant="ghost" size="sm" className="text-destructive" disabled={!can('job.manage')} onClick={() => void remove(job)}>
                          <Trash2 className="size-4" />
                        </Button>
                      </div>
                    </TableCell>
                  </TableRow>
                ))}
              </TableBody>
            </Table>
          )}
        </CardContent>
      </Card>

      <Dialog open={open} onOpenChange={setOpen}>
        <DialogContent className="max-w-3xl">
          <DialogHeader>
            <DialogTitle>{editing ? '编辑职位' : '新增职位'}</DialogTitle>
            <DialogDescription>完善职位信息后即可生成投递链接对外招聘。</DialogDescription>
          </DialogHeader>
          {formLoading ? (
            <LoadingBlock />
          ) : (
            <div className="grid max-h-[65vh] gap-4 overflow-y-auto pr-1 sm:grid-cols-2">
              <div className="space-y-1.5 sm:col-span-2">
                <Label>职位名称 *</Label>
                <Input value={form.title} onChange={(event) => setForm((prev) => ({ ...prev, title: event.target.value }))} />
              </div>
              <div className="space-y-1.5">
                <Label>所属公司 *</Label>
                <Select value={form.companyId} onValueChange={(value) => setForm((prev) => ({ ...prev, companyId: value }))}>
                  <SelectTrigger className="w-full"><SelectValue placeholder="选择公司" /></SelectTrigger>
                  <SelectContent>
                    {companies.map((company) => <SelectItem key={company.id} value={company.id}>{company.name}</SelectItem>)}
                  </SelectContent>
                </Select>
              </div>
              <div className="space-y-1.5">
                <Label>职位分类</Label>
                <Select value={form.categoryId} onValueChange={(value) => setForm((prev) => ({ ...prev, categoryId: value }))}>
                  <SelectTrigger className="w-full"><SelectValue placeholder="选择分类" /></SelectTrigger>
                  <SelectContent>
                    {categories.map((category) => <SelectItem key={category.id} value={category.id}>{category.name}</SelectItem>)}
                  </SelectContent>
                </Select>
              </div>
              <div className="space-y-1.5">
                <Label>工作地点</Label>
                <Input value={form.location} onChange={(event) => setForm((prev) => ({ ...prev, location: event.target.value }))} />
              </div>
              <div className="space-y-1.5">
                <Label>招聘人数</Label>
                <Input type="number" min={1} value={form.headcount} onChange={(event) => setForm((prev) => ({ ...prev, headcount: event.target.value }))} />
              </div>
              <div className="space-y-1.5">
                <Label>薪资下限</Label>
                <Input type="number" value={form.salaryMin} onChange={(event) => setForm((prev) => ({ ...prev, salaryMin: event.target.value }))} />
              </div>
              <div className="space-y-1.5">
                <Label>薪资上限</Label>
                <Input type="number" value={form.salaryMax} onChange={(event) => setForm((prev) => ({ ...prev, salaryMax: event.target.value }))} />
              </div>
              <div className="space-y-1.5">
                <Label>状态</Label>
                <Select value={form.status} onValueChange={(value) => setForm((prev) => ({ ...prev, status: value as JobStatus }))}>
                  <SelectTrigger className="w-full"><SelectValue /></SelectTrigger>
                  <SelectContent>
                    {JOB_STATUSES.map((status) => <SelectItem key={status} value={status}>{JOB_STATUS_LABELS[status]}</SelectItem>)}
                  </SelectContent>
                </Select>
              </div>
              <div className="space-y-1.5 sm:col-span-2">
                <Label>职位描述</Label>
                <Textarea rows={4} value={form.description} onChange={(event) => setForm((prev) => ({ ...prev, description: event.target.value }))} />
              </div>
              <div className="space-y-1.5 sm:col-span-2">
                <Label>任职要求</Label>
                <Textarea rows={4} value={form.requirements} onChange={(event) => setForm((prev) => ({ ...prev, requirements: event.target.value }))} />
              </div>
              <div className="space-y-2 sm:col-span-2">
                <Label>技能要求</Label>
                <div className="grid max-h-44 gap-2 overflow-y-auto rounded-md border p-3 sm:grid-cols-3">
                  {skills.length === 0 ? (
                    <p className="text-xs text-muted-foreground">暂无技能标签，请先在技能管理中添加</p>
                  ) : (
                    skills.map((skill) => (
                      <label key={skill.id} className="flex cursor-pointer items-center gap-2 text-sm">
                        <Checkbox checked={form.skillIds.includes(skill.id)} onCheckedChange={() => toggleSkill(skill.id)} />
                        {skill.name}
                      </label>
                    ))
                  )}
                </div>
              </div>
            </div>
          )}
          <DialogFooter>
            <Button variant="ghost" onClick={() => setOpen(false)}>取消</Button>
            <Button onClick={() => void submit()} disabled={saving || formLoading}>{saving ? '保存中…' : '保存职位'}</Button>
          </DialogFooter>
        </DialogContent>
      </Dialog>
    </div>
  );
}
