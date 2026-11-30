import { useCallback, useEffect, useState } from 'react';
import { Pencil, Plus, Trash2 } from 'lucide-react';
import { http } from '@/lib/http';
import { getApiErrorMessage } from '@/lib/api-error';
import { fmtSalary } from '@/lib/format';
import { PageHeader } from '@/components/common/PageHeader';
import { Pagination } from '@/components/common/Pagination';
import { StatusBadge } from '@/components/common/StatusBadge';
import { EmptyState, LoadingBlock } from '@/components/common/EmptyState';
import { Button } from '@/components/ui/button';
import { Card, CardContent } from '@/components/ui/card';
import { Input } from '@/components/ui/input';
import { Label } from '@/components/ui/label';
import { Textarea } from '@/components/ui/textarea';
import { Table, TableBody, TableCell, TableHead, TableHeader, TableRow } from '@/components/ui/table';
import { Dialog, DialogContent, DialogFooter, DialogHeader, DialogTitle } from '@/components/ui/dialog';
import { toast } from 'sonner';

interface JobRow {
  id: string;
  title: string;
  company_id: string;
  company_name: string;
  category_id: string | null;
  category_name: string | null;
  location: string | null;
  salary_min: number | null;
  salary_max: number | null;
  headcount: number;
  status: string;
  apply_count: number;
  skill_names: string | null;
}

interface CategoryRow {
  id: string;
  name: string;
  parent_id: string | null;
  level: number;
  sort: number;
  status: string;
  parent_name: string | null;
}

interface SkillOption { id: string; name: string }

const emptyJob = {
  title: '', companyId: '', categoryId: 'none', location: '', salaryMin: '', salaryMax: '',
  headcount: '1', status: 'open', description: '', requirements: '', skillIds: [] as string[],
};

export default function Jobs() {
  const [tab, setTab] = useState<'jobs' | 'categories'>('jobs');
  const [jobs, setJobs] = useState<JobRow[]>([]);
  const [total, setTotal] = useState(0);
  const [page, setPage] = useState(1);
  const [keyword, setKeyword] = useState('');
  const [status, setStatus] = useState('all');
  const [loading, setLoading] = useState(true);
  const [categories, setCategories] = useState<CategoryRow[]>([]);
  const [companies, setCompanies] = useState<{ id: string; name: string }[]>([]);
  const [skills, setSkills] = useState<SkillOption[]>([]);
  const [jobOpen, setJobOpen] = useState(false);
  const [editingJob, setEditingJob] = useState<JobRow | null>(null);
  const [jobForm, setJobForm] = useState({ ...emptyJob });
  const [catOpen, setCatOpen] = useState(false);
  const [editingCat, setEditingCat] = useState<CategoryRow | null>(null);
  const [catForm, setCatForm] = useState({ name: '', parentId: 'none', sort: '0', status: 'active' });
  const [busy, setBusy] = useState(false);

  const loadJobs = useCallback(async () => {
    setLoading(true);
    try {
      const res = await http.get('/admin/jobs', { params: { page, pageSize: 20, keyword: keyword || undefined, status: status === 'all' ? undefined : status } });
      setJobs(res.data.items || []);
      setTotal(res.data.total || 0);
    } catch (err) {
      toast.error(getApiErrorMessage(err, '加载职位失败'));
    } finally {
      setLoading(false);
    }
  }, [page, keyword, status]);

  const loadCategories = useCallback(async () => {
    try {
      const res = await http.get('/admin/job-categories');
      setCategories(res.data || []);
    } catch (err) {
      toast.error(getApiErrorMessage(err, '加载分类失败'));
    }
  }, []);

  useEffect(() => { void loadJobs(); }, [loadJobs]);
  useEffect(() => {
    void loadCategories();
    http.get('/admin/companies', { params: { pageSize: 100 } }).then((r) => setCompanies(r.data.items || [])).catch(() => undefined);
    http.get('/admin/skills', { params: { pageSize: 100, status: 'active' } }).then((r) => setSkills(r.data.items || [])).catch(() => undefined);
  }, [loadCategories]);

  const openJob = async (row?: JobRow) => {
    if (row) {
      setEditingJob(row);
      try {
        const res = await http.get(`/admin/jobs/${row.id}`);
        setJobForm({
          title: res.data.title,
          companyId: res.data.company_id,
          categoryId: res.data.category_id || 'none',
          location: res.data.location || '',
          salaryMin: res.data.salary_min != null ? String(res.data.salary_min) : '',
          salaryMax: res.data.salary_max != null ? String(res.data.salary_max) : '',
          headcount: String(res.data.headcount || 1),
          status: res.data.status,
          description: res.data.description || '',
          requirements: res.data.requirements || '',
          skillIds: res.data.skillIds || [],
        });
      } catch (err) {
        toast.error(getApiErrorMessage(err, '加载职位详情失败'));
        return;
      }
    } else {
      setEditingJob(null);
      setJobForm({ ...emptyJob, companyId: companies[0]?.id || '' });
    }
    setJobOpen(true);
  };

  const saveJob = async () => {
    if (!jobForm.title.trim()) { toast.error('请填写职位名称'); return; }
    if (!jobForm.companyId) { toast.error('请选择公司'); return; }
    setBusy(true);
    try {
      const payload = {
        title: jobForm.title,
        companyId: jobForm.companyId,
        categoryId: jobForm.categoryId === 'none' ? null : jobForm.categoryId,
        location: jobForm.location || undefined,
        salaryMin: jobForm.salaryMin ? Number(jobForm.salaryMin) : null,
        salaryMax: jobForm.salaryMax ? Number(jobForm.salaryMax) : null,
        headcount: Number(jobForm.headcount) || 1,
        status: jobForm.status,
        description: jobForm.description || undefined,
        requirements: jobForm.requirements || undefined,
        skillIds: jobForm.skillIds,
      };
      if (editingJob) await http.patch(`/admin/jobs/${editingJob.id}`, payload);
      else await http.post('/admin/jobs', payload);
      toast.success('保存成功');
      setJobOpen(false);
      await loadJobs();
    } catch (err) {
      toast.error(getApiErrorMessage(err, '保存失败'));
    } finally {
      setBusy(false);
    }
  };

  const removeJob = async (row: JobRow) => {
    if (!window.confirm(`确认删除职位「${row.title}」？已有投递时会被拒绝。`)) return;
    try {
      await http.delete(`/admin/jobs/${row.id}`);
      toast.success('已删除');
      await loadJobs();
    } catch (err) {
      toast.error(getApiErrorMessage(err, '删除失败'));
    }
  };

  const saveCategory = async () => {
    if (!catForm.name.trim()) { toast.error('请填写分类名称'); return; }
    setBusy(true);
    try {
      const payload = {
        name: catForm.name,
        parentId: catForm.parentId === 'none' ? null : catForm.parentId,
        sort: Number(catForm.sort) || 0,
        status: catForm.status,
      };
      if (editingCat) await http.patch(`/admin/job-categories/${editingCat.id}`, payload);
      else await http.post('/admin/job-categories', payload);
      toast.success('保存成功');
      setCatOpen(false);
      await loadCategories();
    } catch (err) {
      toast.error(getApiErrorMessage(err, '保存失败'));
    } finally {
      setBusy(false);
    }
  };

  const removeCategory = async (row: CategoryRow) => {
    if (!window.confirm(`确认删除分类「${row.name}」？存在子级或被职位引用时会被拒绝。`)) return;
    try {
      await http.delete(`/admin/job-categories/${row.id}`);
      toast.success('已删除');
      await loadCategories();
    } catch (err) {
      toast.error(getApiErrorMessage(err, '删除失败'));
    }
  };

  return (
    <div className="space-y-4">
      <PageHeader
        title="职位与分类"
        description="职位配置关联公司、分类与技能；分类支持多级树。"
        actions={
          <Button size="sm" onClick={() => { if (tab === 'jobs') void openJob(); else { setEditingCat(null); setCatForm({ name: '', parentId: 'none', sort: '0', status: 'active' }); setCatOpen(true); } }}>
            <Plus className="mr-1 h-4 w-4" />{tab === 'jobs' ? '新增职位' : '新增分类'}
          </Button>
        }
      />

      <div className="flex gap-1 border-b border-border pb-1">
        {[{ value: 'jobs', label: '职位列表' }, { value: 'categories', label: '职位分类' }].map((item) => (
          <button
            key={item.value}
            className={`rounded-md px-3 py-1.5 text-xs ${tab === item.value ? 'bg-primary/10 font-medium text-primary' : 'text-muted-foreground hover:bg-slate-100'}`}
            onClick={() => setTab(item.value as 'jobs' | 'categories')}
          >
            {item.label}
          </button>
        ))}
      </div>

      {tab === 'jobs' ? (
        <Card className="border-border/80 shadow-none">
          <CardContent className="space-y-3 p-3">
            <div className="flex flex-wrap gap-2">
              <Input className="max-w-xs" placeholder="搜索职位 / 公司" value={keyword} onChange={(e) => setKeyword(e.target.value)} onKeyDown={(e) => { if (e.key === 'Enter') setPage(1); }} />
              <select className="h-10 rounded-md border border-input bg-background px-3 text-sm" value={status} onChange={(e) => { setStatus(e.target.value); setPage(1); }}>
                <option value="all">全部状态</option><option value="open">在招</option><option value="draft">草稿</option><option value="paused">暂停</option><option value="closed">关闭</option>
              </select>
              <Button variant="outline" onClick={() => { setPage(1); void loadJobs(); }}>搜索</Button>
            </div>
            {loading ? <LoadingBlock /> : jobs.length === 0 ? <EmptyState title="暂无职位" /> : (
              <>
                <div className="overflow-x-auto rounded-lg border border-border">
                  <Table>
                    <TableHeader>
                      <TableRow>
                        <TableHead>职位</TableHead>
                        <TableHead>公司 / 分类</TableHead>
                        <TableHead>地点</TableHead>
                        <TableHead>薪资</TableHead>
                        <TableHead>招聘人数</TableHead>
                        <TableHead>投递量</TableHead>
                        <TableHead>状态</TableHead>
                        <TableHead>技能</TableHead>
                        <TableHead className="text-right">操作</TableHead>
                      </TableRow>
                    </TableHeader>
                    <TableBody>
                      {jobs.map((row) => (
                        <TableRow key={row.id}>
                          <TableCell className="text-sm font-medium">{row.title}</TableCell>
                          <TableCell>
                            <div className="text-xs">{row.company_name}</div>
                            <div className="text-[11px] text-muted-foreground">{row.category_name || '未分类'}</div>
                          </TableCell>
                          <TableCell className="text-xs">{row.location || '-'}</TableCell>
                          <TableCell className="text-xs">{fmtSalary(row.salary_min, row.salary_max)}</TableCell>
                          <TableCell className="text-sm tabular-nums">{row.headcount}</TableCell>
                          <TableCell className="text-sm tabular-nums">{row.apply_count}</TableCell>
                          <TableCell><StatusBadge value={row.status} label={{ open: '在招', draft: '草稿', paused: '暂停', closed: '关闭' }[row.status] || row.status} /></TableCell>
                          <TableCell className="max-w-[160px] truncate text-[11px] text-muted-foreground">{row.skill_names || '-'}</TableCell>
                          <TableCell>
                            <div className="flex justify-end gap-1">
                              <Button size="sm" variant="ghost" onClick={() => void openJob(row)}><Pencil className="h-4 w-4" /></Button>
                              <Button size="sm" variant="ghost" className="text-rose-600" onClick={() => void removeJob(row)}><Trash2 className="h-4 w-4" /></Button>
                            </div>
                          </TableCell>
                        </TableRow>
                      ))}
                    </TableBody>
                  </Table>
                </div>
                <Pagination page={page} pageSize={20} total={total} onChange={setPage} />
              </>
            )}
          </CardContent>
        </Card>
      ) : (
        <Card className="border-border/80 shadow-none">
          <CardContent className="space-y-3 p-3">
            <div className="overflow-x-auto rounded-lg border border-border">
              <Table>
                <TableHeader>
                  <TableRow>
                    <TableHead>分类名称</TableHead>
                    <TableHead>父级</TableHead>
                    <TableHead>层级</TableHead>
                    <TableHead>排序</TableHead>
                    <TableHead>状态</TableHead>
                    <TableHead className="text-right">操作</TableHead>
                  </TableRow>
                </TableHeader>
                <TableBody>
                  {categories.map((row) => (
                    <TableRow key={row.id}>
                      <TableCell className="text-sm font-medium" style={{ paddingLeft: `${12 + (row.level - 1) * 20}px` }}>{row.name}</TableCell>
                      <TableCell className="text-xs">{row.parent_name || '-'}</TableCell>
                      <TableCell className="text-xs">{row.level}</TableCell>
                      <TableCell className="text-xs">{row.sort}</TableCell>
                      <TableCell><StatusBadge value={row.status} label={row.status === 'active' ? '启用' : '停用'} /></TableCell>
                      <TableCell>
                        <div className="flex justify-end gap-1">
                          <Button size="sm" variant="ghost" onClick={() => { setEditingCat(row); setCatForm({ name: row.name, parentId: row.parent_id || 'none', sort: String(row.sort), status: row.status }); setCatOpen(true); }}><Pencil className="h-4 w-4" /></Button>
                          <Button size="sm" variant="ghost" className="text-rose-600" onClick={() => void removeCategory(row)}><Trash2 className="h-4 w-4" /></Button>
                        </div>
                      </TableCell>
                    </TableRow>
                  ))}
                </TableBody>
              </Table>
            </div>
          </CardContent>
        </Card>
      )}

      <Dialog open={jobOpen} onOpenChange={setJobOpen}>
        <DialogContent className="max-h-[85vh] overflow-y-auto sm:max-w-2xl">
          <DialogHeader><DialogTitle>{editingJob ? '编辑职位' : '新增职位'}</DialogTitle></DialogHeader>
          <div className="grid gap-3 sm:grid-cols-2">
            <div className="sm:col-span-2"><Label className="mb-1 block text-xs">职位名称 *</Label><Input value={jobForm.title} onChange={(e) => setJobForm({ ...jobForm, title: e.target.value })} /></div>
            <div><Label className="mb-1 block text-xs">公司 *</Label>
              <select className="h-10 w-full rounded-md border border-input bg-background px-3 text-sm" value={jobForm.companyId} onChange={(e) => setJobForm({ ...jobForm, companyId: e.target.value })}>
                {companies.map((c) => <option key={c.id} value={c.id}>{c.name}</option>)}
              </select>
            </div>
            <div><Label className="mb-1 block text-xs">分类</Label>
              <select className="h-10 w-full rounded-md border border-input bg-background px-3 text-sm" value={jobForm.categoryId} onChange={(e) => setJobForm({ ...jobForm, categoryId: e.target.value })}>
                <option value="none">未分类</option>
                {categories.map((c) => <option key={c.id} value={c.id}>{'　'.repeat(c.level - 1)}{c.name}</option>)}
              </select>
            </div>
            <div><Label className="mb-1 block text-xs">工作地点</Label><Input value={jobForm.location} onChange={(e) => setJobForm({ ...jobForm, location: e.target.value })} /></div>
            <div><Label className="mb-1 block text-xs">招聘人数</Label><Input type="number" value={jobForm.headcount} onChange={(e) => setJobForm({ ...jobForm, headcount: e.target.value })} /></div>
            <div><Label className="mb-1 block text-xs">薪资下限</Label><Input type="number" value={jobForm.salaryMin} onChange={(e) => setJobForm({ ...jobForm, salaryMin: e.target.value })} /></div>
            <div><Label className="mb-1 block text-xs">薪资上限</Label><Input type="number" value={jobForm.salaryMax} onChange={(e) => setJobForm({ ...jobForm, salaryMax: e.target.value })} /></div>
            <div><Label className="mb-1 block text-xs">状态</Label>
              <select className="h-10 w-full rounded-md border border-input bg-background px-3 text-sm" value={jobForm.status} onChange={(e) => setJobForm({ ...jobForm, status: e.target.value })}>
                <option value="draft">草稿</option><option value="open">在招</option><option value="paused">暂停</option><option value="closed">关闭</option>
              </select>
            </div>
            <div className="sm:col-span-2"><Label className="mb-1 block text-xs">职位描述</Label><Textarea rows={3} value={jobForm.description} onChange={(e) => setJobForm({ ...jobForm, description: e.target.value })} /></div>
            <div className="sm:col-span-2"><Label className="mb-1 block text-xs">岗位要求</Label><Textarea rows={3} value={jobForm.requirements} onChange={(e) => setJobForm({ ...jobForm, requirements: e.target.value })} /></div>
            <div className="sm:col-span-2">
              <Label className="mb-1 block text-xs">技能标签</Label>
              <div className="flex flex-wrap gap-1.5">
                {skills.map((s) => {
                  const active = jobForm.skillIds.includes(s.id);
                  return (
                    <button
                      key={s.id}
                      type="button"
                      className={`rounded-full border px-2.5 py-1 text-xs ${active ? 'border-primary bg-primary/10 text-primary' : 'border-border text-muted-foreground'}`}
                      onClick={() => setJobForm({ ...jobForm, skillIds: active ? jobForm.skillIds.filter((id) => id !== s.id) : [...jobForm.skillIds, s.id] })}
                    >
                      {s.name}
                    </button>
                  );
                })}
              </div>
            </div>
          </div>
          <DialogFooter>
            <Button variant="outline" onClick={() => setJobOpen(false)}>取消</Button>
            <Button disabled={busy} onClick={() => void saveJob()}>{busy ? '保存中...' : '保存'}</Button>
          </DialogFooter>
        </DialogContent>
      </Dialog>

      <Dialog open={catOpen} onOpenChange={setCatOpen}>
        <DialogContent className="sm:max-w-md">
          <DialogHeader><DialogTitle>{editingCat ? '编辑分类' : '新增分类'}</DialogTitle></DialogHeader>
          <div className="space-y-3">
            <div><Label className="mb-1 block text-xs">分类名称 *</Label><Input value={catForm.name} onChange={(e) => setCatForm({ ...catForm, name: e.target.value })} /></div>
            <div><Label className="mb-1 block text-xs">父级分类</Label>
              <select className="h-10 w-full rounded-md border border-input bg-background px-3 text-sm" value={catForm.parentId} onChange={(e) => setCatForm({ ...catForm, parentId: e.target.value })}>
                <option value="none">无（一级分类）</option>
                {categories.filter((c) => c.id !== editingCat?.id).map((c) => <option key={c.id} value={c.id}>{'　'.repeat(c.level - 1)}{c.name}</option>)}
              </select>
            </div>
            <div><Label className="mb-1 block text-xs">排序</Label><Input type="number" value={catForm.sort} onChange={(e) => setCatForm({ ...catForm, sort: e.target.value })} /></div>
            <div><Label className="mb-1 block text-xs">状态</Label>
              <select className="h-10 w-full rounded-md border border-input bg-background px-3 text-sm" value={catForm.status} onChange={(e) => setCatForm({ ...catForm, status: e.target.value })}>
                <option value="active">启用</option><option value="disabled">停用</option>
              </select>
            </div>
          </div>
          <DialogFooter>
            <Button variant="outline" onClick={() => setCatOpen(false)}>取消</Button>
            <Button disabled={busy} onClick={() => void saveCategory()}>{busy ? '保存中...' : '保存'}</Button>
          </DialogFooter>
        </DialogContent>
      </Dialog>
    </div>
  );
}
