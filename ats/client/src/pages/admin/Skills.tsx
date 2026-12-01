import { useCallback, useEffect, useMemo, useState } from 'react';
import { Pencil, Plus, Search, Tags, Trash2 } from 'lucide-react';
import { toast } from 'sonner';

import { PageHeader } from '@/components/common/PageHeader';
import { EmptyState } from '@/components/common/EmptyState';
import { LoadingBlock } from '@/components/common/EmptyState';
import { Badge } from '@/components/ui/badge';
import { Button } from '@/components/ui/button';
import { Card, CardContent } from '@/components/ui/card';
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
import { http } from '@/lib/http';
import { getApiErrorMessage } from '@/lib/api-error';
import { useAuth } from '@/lib/auth';

type AnyRecord = Record<string, any>;

const normalizeList = (raw: any): AnyRecord[] => {
  if (Array.isArray(raw)) return raw;
  const items = raw?.items ?? raw?.list ?? raw?.rows ?? raw?.data ?? [];
  return Array.isArray(items) ? items : [];
};

const blank = { name: '', category: '', status: 'active' };

export default function Skills() {
  const { can } = useAuth();
  const [items, setItems] = useState<AnyRecord[]>([]);
  const [loading, setLoading] = useState(true);
  const [keyword, setKeyword] = useState('');
  const [categoryFilter, setCategoryFilter] = useState('all');
  const [open, setOpen] = useState(false);
  const [editing, setEditing] = useState<AnyRecord | null>(null);
  const [form, setForm] = useState(blank);
  const [saving, setSaving] = useState(false);

  const load = useCallback(async () => {
    setLoading(true);
    try {
      const res = await http.get('/admin/skills');
      setItems(normalizeList(res.data));
    } catch (error) {
      toast.error(getApiErrorMessage(error, '技能列表加载失败'));
      setItems([]);
    } finally {
      setLoading(false);
    }
  }, []);

  useEffect(() => {
    void load();
  }, [load]);

  const categories = useMemo(
    () => Array.from(new Set(items.map((item) => item.category).filter(Boolean))) as string[],
    [items],
  );

  const filtered = useMemo(
    () =>
      items.filter((item) => {
        const matchedKeyword = !keyword || String(item.name ?? '').toLowerCase().includes(keyword.toLowerCase());
        const matchedCategory = categoryFilter === 'all' || item.category === categoryFilter;
        return matchedKeyword && matchedCategory;
      }),
    [items, keyword, categoryFilter],
  );

  const openCreate = () => {
    setEditing(null);
    setForm(blank);
    setOpen(true);
  };

  const openEdit = (item: AnyRecord) => {
    setEditing(item);
    setForm({ name: item.name ?? '', category: item.category ?? '', status: item.status ?? 'active' });
    setOpen(true);
  };

  const submit = async () => {
    if (!form.name.trim()) {
      toast.warning('请填写技能名称');
      return;
    }
    setSaving(true);
    try {
      const payload = { name: form.name.trim(), category: form.category || undefined, status: form.status };
      if (editing) await http.patch(`/admin/skills/${editing.id}`, payload);
      else await http.post('/admin/skills', payload);
      toast.success(editing ? '技能已更新' : '技能已创建');
      setOpen(false);
      await load();
    } catch (error) {
      toast.error(getApiErrorMessage(error, '保存失败'));
    } finally {
      setSaving(false);
    }
  };

  const remove = async (item: AnyRecord) => {
    if (!window.confirm(`确认删除技能「${item.name}」？若已被职位引用，系统会自动改为禁用。`)) return;
    try {
      const res = await http.delete(`/admin/skills/${item.id}`);
      toast.success(res.data?.disabled ? '该技能已被职位引用，已改为禁用' : '技能已删除');
      await load();
    } catch (error) {
      toast.error(getApiErrorMessage(error, '删除失败'));
    }
  };

  return (
    <div className="space-y-5">
      <PageHeader
        title="技能标签"
        description="维护候选人技能标签与职位技能要求"
        actions={can('skill.manage') ? <Button onClick={openCreate}><Plus className="size-4" /> 新增技能</Button> : null}
      />

      <Card>
        <CardContent className="space-y-4 p-4">
          <div className="flex flex-wrap items-end gap-3">
            <div className="min-w-56 flex-1 space-y-1.5">
              <Label>搜索</Label>
              <div className="relative">
                <Search className="absolute left-3 top-1/2 size-4 -translate-y-1/2 text-muted-foreground" />
                <Input className="pl-9" value={keyword} onChange={(event) => setKeyword(event.target.value)} placeholder="技能名称" />
              </div>
            </div>
            <div className="w-44 space-y-1.5">
              <Label>分类</Label>
              <Select value={categoryFilter} onValueChange={setCategoryFilter}>
                <SelectTrigger className="w-full"><SelectValue /></SelectTrigger>
                <SelectContent>
                  <SelectItem value="all">全部分类</SelectItem>
                  {categories.map((category) => <SelectItem key={category} value={category}>{category}</SelectItem>)}
                </SelectContent>
              </Select>
            </div>
          </div>

          {loading ? (
            <LoadingBlock />
          ) : filtered.length === 0 ? (
            <EmptyState
              title="暂无技能标签"
              description="添加技能后可在职位中勾选技能要求"
              action={can('skill.manage') ? <Button variant="outline" onClick={openCreate}>新增技能</Button> : null}
            />
          ) : (
            <Table>
              <TableHeader>
                <TableRow>
                  <TableHead>技能名称</TableHead>
                  <TableHead>分类</TableHead>
                  <TableHead>状态</TableHead>
                  <TableHead className="text-right">操作</TableHead>
                </TableRow>
              </TableHeader>
              <TableBody>
                {filtered.map((item) => (
                  <TableRow key={item.id}>
                    <TableCell>
                      <div className="flex items-center gap-2 font-medium">
                        <Tags className="size-4 text-muted-foreground" />
                        {item.name}
                      </div>
                    </TableCell>
                    <TableCell>{item.category || '—'}</TableCell>
                    <TableCell>
                      <Badge variant={item.status === 'active' ? 'default' : 'secondary'}>
                        {item.status === 'active' ? '启用' : '禁用'}
                      </Badge>
                    </TableCell>
                    <TableCell>
                      <div className="flex justify-end gap-1">
                        <Button variant="ghost" size="sm" disabled={!can('skill.manage')} onClick={() => openEdit(item)}>
                          <Pencil className="size-4" />
                        </Button>
                        <Button variant="ghost" size="sm" className="text-destructive" disabled={!can('skill.manage')} onClick={() => void remove(item)}>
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
        <DialogContent>
          <DialogHeader>
            <DialogTitle>{editing ? '编辑技能' : '新增技能'}</DialogTitle>
            <DialogDescription>技能名称需唯一，被职位引用时删除会转为禁用。</DialogDescription>
          </DialogHeader>
          <div className="space-y-4">
            <div className="space-y-1.5">
              <Label>技能名称 *</Label>
              <Input value={form.name} onChange={(event) => setForm((prev) => ({ ...prev, name: event.target.value }))} />
            </div>
            <div className="space-y-1.5">
              <Label>分类</Label>
              <Input value={form.category} onChange={(event) => setForm((prev) => ({ ...prev, category: event.target.value }))} placeholder="例如：后端开发" />
            </div>
            <div className="space-y-1.5">
              <Label>状态</Label>
              <Select value={form.status} onValueChange={(value) => setForm((prev) => ({ ...prev, status: value }))}>
                <SelectTrigger className="w-full"><SelectValue /></SelectTrigger>
                <SelectContent>
                  <SelectItem value="active">启用</SelectItem>
                  <SelectItem value="inactive">禁用</SelectItem>
                </SelectContent>
              </Select>
            </div>
          </div>
          <DialogFooter>
            <Button variant="ghost" onClick={() => setOpen(false)}>取消</Button>
            <Button onClick={() => void submit()} disabled={saving}>{saving ? '保存中…' : '保存'}</Button>
          </DialogFooter>
        </DialogContent>
      </Dialog>
    </div>
  );
}
