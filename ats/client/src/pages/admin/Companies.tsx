import { useCallback, useEffect, useMemo, useState } from 'react';
import { Building2, Pencil, Plus, Search, Trash2 } from 'lucide-react';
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
import { fmtDateTime } from '@/lib/format';
import { useAuth } from '@/lib/auth';

type AnyRecord = Record<string, any>;

const normalizeList = (raw: any): AnyRecord[] => {
  if (Array.isArray(raw)) return raw;
  const items = raw?.items ?? raw?.list ?? raw?.rows ?? raw?.data ?? [];
  return Array.isArray(items) ? items : [];
};

const blank = { name: '', creditCode: '', address: '', contactName: '', contactPhone: '', status: 'active' };

export default function Companies() {
  const { can } = useAuth();
  const [items, setItems] = useState<AnyRecord[]>([]);
  const [loading, setLoading] = useState(true);
  const [keyword, setKeyword] = useState('');
  const [statusFilter, setStatusFilter] = useState('all');
  const [open, setOpen] = useState(false);
  const [editing, setEditing] = useState<AnyRecord | null>(null);
  const [form, setForm] = useState(blank);
  const [saving, setSaving] = useState(false);

  const load = useCallback(async () => {
    setLoading(true);
    try {
      const res = await http.get('/admin/companies');
      setItems(normalizeList(res.data));
    } catch (error) {
      toast.error(getApiErrorMessage(error, '公司列表加载失败'));
      setItems([]);
    } finally {
      setLoading(false);
    }
  }, []);

  useEffect(() => {
    void load();
  }, [load]);

  const filtered = useMemo(
    () =>
      items.filter((item) => {
        const matchedKeyword = !keyword || String(item.name ?? '').toLowerCase().includes(keyword.toLowerCase()) || String(item.creditCode ?? '').includes(keyword);
        const matchedStatus = statusFilter === 'all' || (item.status ?? 'active') === statusFilter;
        return matchedKeyword && matchedStatus;
      }),
    [items, keyword, statusFilter],
  );

  const openCreate = () => {
    setEditing(null);
    setForm(blank);
    setOpen(true);
  };

  const openEdit = (item: AnyRecord) => {
    setEditing(item);
    setForm({
      name: item.name ?? '',
      creditCode: item.creditCode ?? '',
      address: item.address ?? '',
      contactName: item.contactName ?? '',
      contactPhone: item.contactPhone ?? '',
      status: item.status ?? 'active',
    });
    setOpen(true);
  };

  const submit = async () => {
    if (!form.name.trim()) {
      toast.warning('请填写公司名称');
      return;
    }
    setSaving(true);
    try {
      const payload = {
        name: form.name.trim(),
        creditCode: form.creditCode || undefined,
        address: form.address || undefined,
        contactName: form.contactName || undefined,
        contactPhone: form.contactPhone || undefined,
        status: form.status,
      };
      if (editing) await http.patch(`/admin/companies/${editing.id}`, payload);
      else await http.post('/admin/companies', payload);
      toast.success(editing ? '公司信息已更新' : '公司已创建');
      setOpen(false);
      await load();
    } catch (error) {
      toast.error(getApiErrorMessage(error, '保存失败'));
    } finally {
      setSaving(false);
    }
  };

  const remove = async (item: AnyRecord) => {
    if (!window.confirm(`确认删除公司「${item.name}」？存在关联职位时将无法删除。`)) return;
    try {
      await http.delete(`/admin/companies/${item.id}`);
      toast.success('公司已删除');
      await load();
    } catch (error) {
      toast.error(getApiErrorMessage(error, '删除失败：该公司可能仍有关联职位或投递'));
    }
  };

  return (
    <div className="space-y-5">
      <PageHeader
        title="公司管理"
        description="维护招聘主体信息与联系人"
        actions={
          can('company.manage') ? (
            <Button onClick={openCreate}><Plus className="size-4" /> 新增公司</Button>
          ) : null
        }
      />

      <Card>
        <CardContent className="space-y-4 p-4">
          <div className="flex flex-wrap items-end gap-3">
            <div className="min-w-56 flex-1 space-y-1.5">
              <Label>搜索</Label>
              <div className="relative">
                <Search className="absolute left-3 top-1/2 size-4 -translate-y-1/2 text-muted-foreground" />
                <Input className="pl-9" value={keyword} onChange={(event) => setKeyword(event.target.value)} placeholder="公司名称 / 信用代码" />
              </div>
            </div>
            <div className="w-40 space-y-1.5">
              <Label>状态</Label>
              <Select value={statusFilter} onValueChange={setStatusFilter}>
                <SelectTrigger className="w-full"><SelectValue /></SelectTrigger>
                <SelectContent>
                  <SelectItem value="all">全部</SelectItem>
                  <SelectItem value="active">合作中</SelectItem>
                  <SelectItem value="inactive">已停用</SelectItem>
                </SelectContent>
              </Select>
            </div>
          </div>

          {loading ? (
            <LoadingBlock />
          ) : filtered.length === 0 ? (
            <EmptyState
              title="暂无公司"
              description="添加招聘主体后即可创建职位"
              action={can('company.manage') ? <Button variant="outline" onClick={openCreate}>新增公司</Button> : null}
            />
          ) : (
            <Table>
              <TableHeader>
                <TableRow>
                  <TableHead>公司名称</TableHead>
                  <TableHead>统一信用代码</TableHead>
                  <TableHead>联系人</TableHead>
                  <TableHead>联系电话</TableHead>
                  <TableHead>地址</TableHead>
                  <TableHead>状态</TableHead>
                  <TableHead>更新时间</TableHead>
                  <TableHead className="text-right">操作</TableHead>
                </TableRow>
              </TableHeader>
              <TableBody>
                {filtered.map((item) => (
                  <TableRow key={item.id}>
                    <TableCell>
                      <div className="flex items-center gap-2 font-medium">
                        <Building2 className="size-4 text-muted-foreground" />
                        {item.name}
                      </div>
                    </TableCell>
                    <TableCell className="font-mono text-xs">{item.creditCode || '—'}</TableCell>
                    <TableCell>{item.contactName || '—'}</TableCell>
                    <TableCell>{item.contactPhone || '—'}</TableCell>
                    <TableCell className="max-w-56 truncate text-muted-foreground">{item.address || '—'}</TableCell>
                    <TableCell>
                      <Badge variant={item.status === 'active' ? 'default' : 'secondary'}>
                        {item.status === 'active' ? '合作中' : '已停用'}
                      </Badge>
                    </TableCell>
                    <TableCell className="text-muted-foreground">{fmtDateTime(item.updatedAt)}</TableCell>
                    <TableCell>
                      <div className="flex justify-end gap-1">
                        <Button variant="ghost" size="sm" disabled={!can('company.manage')} onClick={() => openEdit(item)}>
                          <Pencil className="size-4" />
                        </Button>
                        <Button variant="ghost" size="sm" className="text-destructive" disabled={!can('company.manage')} onClick={() => void remove(item)}>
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
        <DialogContent className="max-w-xl">
          <DialogHeader>
            <DialogTitle>{editing ? '编辑公司' : '新增公司'}</DialogTitle>
            <DialogDescription>公司名称需唯一，保存后可用于发布职位。</DialogDescription>
          </DialogHeader>
          <div className="grid gap-4 sm:grid-cols-2">
            <div className="space-y-1.5 sm:col-span-2">
              <Label>公司名称 *</Label>
              <Input value={form.name} onChange={(event) => setForm((prev) => ({ ...prev, name: event.target.value }))} />
            </div>
            <div className="space-y-1.5">
              <Label>统一信用代码</Label>
              <Input value={form.creditCode} onChange={(event) => setForm((prev) => ({ ...prev, creditCode: event.target.value }))} />
            </div>
            <div className="space-y-1.5">
              <Label>状态</Label>
              <Select value={form.status} onValueChange={(value) => setForm((prev) => ({ ...prev, status: value }))}>
                <SelectTrigger className="w-full"><SelectValue /></SelectTrigger>
                <SelectContent>
                  <SelectItem value="active">合作中</SelectItem>
                  <SelectItem value="inactive">已停用</SelectItem>
                </SelectContent>
              </Select>
            </div>
            <div className="space-y-1.5">
              <Label>联系人</Label>
              <Input value={form.contactName} onChange={(event) => setForm((prev) => ({ ...prev, contactName: event.target.value }))} />
            </div>
            <div className="space-y-1.5">
              <Label>联系电话</Label>
              <Input value={form.contactPhone} onChange={(event) => setForm((prev) => ({ ...prev, contactPhone: event.target.value }))} />
            </div>
            <div className="space-y-1.5 sm:col-span-2">
              <Label>地址</Label>
              <Input value={form.address} onChange={(event) => setForm((prev) => ({ ...prev, address: event.target.value }))} />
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
