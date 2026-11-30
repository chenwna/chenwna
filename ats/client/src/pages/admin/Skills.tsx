import { useCallback, useEffect, useState } from 'react';
import { Pencil, Plus, Trash2 } from 'lucide-react';
import { http } from '@/lib/http';
import { getApiErrorMessage } from '@/lib/api-error';
import { PageHeader } from '@/components/common/PageHeader';
import { Pagination } from '@/components/common/Pagination';
import { StatusBadge } from '@/components/common/StatusBadge';
import { EmptyState, LoadingBlock } from '@/components/common/EmptyState';
import { Button } from '@/components/ui/button';
import { Card, CardContent } from '@/components/ui/card';
import { Input } from '@/components/ui/input';
import { Label } from '@/components/ui/label';
import { Table, TableBody, TableCell, TableHead, TableHeader, TableRow } from '@/components/ui/table';
import { Dialog, DialogContent, DialogFooter, DialogHeader, DialogTitle } from '@/components/ui/dialog';
import { toast } from 'sonner';

interface SkillRow {
  id: string;
  name: string;
  category: string | null;
  status: string;
  job_count: number;
}

export default function Skills() {
  const [rows, setRows] = useState<SkillRow[]>([]);
  const [total, setTotal] = useState(0);
  const [page, setPage] = useState(1);
  const [keyword, setKeyword] = useState('');
  const [loading, setLoading] = useState(true);
  const [open, setOpen] = useState(false);
  const [editing, setEditing] = useState<SkillRow | null>(null);
  const [form, setForm] = useState({ name: '', category: '', status: 'active' });
  const [busy, setBusy] = useState(false);

  const load = useCallback(async () => {
    setLoading(true);
    try {
      const res = await http.get('/admin/skills', { params: { page, pageSize: 20, keyword: keyword || undefined } });
      setRows(res.data.items || []);
      setTotal(res.data.total || 0);
    } catch (err) {
      toast.error(getApiErrorMessage(err, '加载技能失败'));
    } finally {
      setLoading(false);
    }
  }, [page, keyword]);

  useEffect(() => { void load(); }, [load]);

  const save = async () => {
    if (!form.name.trim()) { toast.error('请填写技能名称'); return; }
    setBusy(true);
    try {
      if (editing) await http.patch(`/admin/skills/${editing.id}`, form);
      else await http.post('/admin/skills', form);
      toast.success('保存成功');
      setOpen(false);
      await load();
    } catch (err) {
      toast.error(getApiErrorMessage(err, '保存失败'));
    } finally {
      setBusy(false);
    }
  };

  const remove = async (row: SkillRow) => {
    if (!window.confirm(`确认删除「${row.name}」？被职位引用时将自动改为禁用。`)) return;
    try {
      const res = await http.delete(`/admin/skills/${row.id}`);
      toast.success(res.data.disabled ? '技能已被引用，已改为禁用' : '已删除');
      await load();
    } catch (err) {
      toast.error(getApiErrorMessage(err, '删除失败'));
    }
  };

  return (
    <div className="space-y-4">
      <PageHeader
        title="技能标签"
        description="技能用于职位配置与候选人匹配度计算；被引用时删除会转为禁用。"
        actions={<Button size="sm" onClick={() => { setEditing(null); setForm({ name: '', category: '', status: 'active' }); setOpen(true); }}><Plus className="mr-1 h-4 w-4" />新增技能</Button>}
      />

      <Card className="border-border/80 shadow-none">
        <CardContent className="space-y-3 p-3">
          <div className="flex gap-2">
            <Input className="max-w-xs" placeholder="搜索技能名称" value={keyword} onChange={(e) => setKeyword(e.target.value)} onKeyDown={(e) => { if (e.key === 'Enter') setPage(1); }} />
            <Button variant="outline" onClick={() => { setPage(1); void load(); }}>搜索</Button>
          </div>
          {loading ? <LoadingBlock /> : rows.length === 0 ? <EmptyState title="暂无技能标签" /> : (
            <>
              <div className="overflow-x-auto rounded-lg border border-border">
                <Table>
                  <TableHeader>
                    <TableRow>
                      <TableHead>技能名称</TableHead>
                      <TableHead>分类</TableHead>
                      <TableHead>被职位引用</TableHead>
                      <TableHead>状态</TableHead>
                      <TableHead className="text-right">操作</TableHead>
                    </TableRow>
                  </TableHeader>
                  <TableBody>
                    {rows.map((row) => (
                      <TableRow key={row.id}>
                        <TableCell className="text-sm font-medium">{row.name}</TableCell>
                        <TableCell className="text-xs">{row.category || '-'}</TableCell>
                        <TableCell className="text-sm tabular-nums">{row.job_count}</TableCell>
                        <TableCell><StatusBadge value={row.status} label={row.status === 'active' ? '启用' : '禁用'} /></TableCell>
                        <TableCell>
                          <div className="flex justify-end gap-1">
                            <Button size="sm" variant="ghost" onClick={() => { setEditing(row); setForm({ name: row.name, category: row.category || '', status: row.status }); setOpen(true); }}><Pencil className="h-4 w-4" /></Button>
                            <Button size="sm" variant="ghost" className="text-rose-600" onClick={() => void remove(row)}><Trash2 className="h-4 w-4" /></Button>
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

      <Dialog open={open} onOpenChange={setOpen}>
        <DialogContent className="sm:max-w-sm">
          <DialogHeader><DialogTitle>{editing ? '编辑技能' : '新增技能'}</DialogTitle></DialogHeader>
          <div className="space-y-3">
            <div><Label className="mb-1 block text-xs">技能名称 *</Label><Input value={form.name} onChange={(e) => setForm({ ...form, name: e.target.value })} /></div>
            <div><Label className="mb-1 block text-xs">分类</Label><Input value={form.category} onChange={(e) => setForm({ ...form, category: e.target.value })} placeholder="技术 / 产品 / 职能" /></div>
            <div><Label className="mb-1 block text-xs">状态</Label>
              <select className="h-10 w-full rounded-md border border-input bg-background px-3 text-sm" value={form.status} onChange={(e) => setForm({ ...form, status: e.target.value })}>
                <option value="active">启用</option><option value="disabled">禁用</option>
              </select>
            </div>
          </div>
          <DialogFooter>
            <Button variant="outline" onClick={() => setOpen(false)}>取消</Button>
            <Button disabled={busy} onClick={() => void save()}>{busy ? '保存中...' : '保存'}</Button>
          </DialogFooter>
        </DialogContent>
      </Dialog>
    </div>
  );
}
