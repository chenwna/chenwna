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

interface CompanyRow {
  id: string;
  name: string;
  credit_code: string | null;
  address: string | null;
  contact_name: string | null;
  contact_phone: string | null;
  status: string;
  job_count: number;
}

export default function Companies() {
  const [rows, setRows] = useState<CompanyRow[]>([]);
  const [total, setTotal] = useState(0);
  const [page, setPage] = useState(1);
  const [keyword, setKeyword] = useState('');
  const [loading, setLoading] = useState(true);
  const [open, setOpen] = useState(false);
  const [editing, setEditing] = useState<CompanyRow | null>(null);
  const [form, setForm] = useState({ name: '', creditCode: '', address: '', contactName: '', contactPhone: '', status: 'active' });
  const [busy, setBusy] = useState(false);

  const load = useCallback(async () => {
    setLoading(true);
    try {
      const res = await http.get('/admin/companies', { params: { page, pageSize: 20, keyword: keyword || undefined } });
      setRows(res.data.items || []);
      setTotal(res.data.total || 0);
    } catch (err) {
      toast.error(getApiErrorMessage(err, '加载公司失败'));
    } finally {
      setLoading(false);
    }
  }, [page, keyword]);

  useEffect(() => { void load(); }, [load]);

  const openCreate = () => {
    setEditing(null);
    setForm({ name: '', creditCode: '', address: '', contactName: '', contactPhone: '', status: 'active' });
    setOpen(true);
  };

  const openEdit = (row: CompanyRow) => {
    setEditing(row);
    setForm({
      name: row.name, creditCode: row.credit_code || '', address: row.address || '',
      contactName: row.contact_name || '', contactPhone: row.contact_phone || '', status: row.status,
    });
    setOpen(true);
  };

  const save = async () => {
    if (!form.name.trim()) { toast.error('请填写公司名称'); return; }
    setBusy(true);
    try {
      if (editing) await http.patch(`/admin/companies/${editing.id}`, form);
      else await http.post('/admin/companies', form);
      toast.success('保存成功');
      setOpen(false);
      await load();
    } catch (err) {
      toast.error(getApiErrorMessage(err, '保存失败'));
    } finally {
      setBusy(false);
    }
  };

  const remove = async (row: CompanyRow) => {
    if (!window.confirm(`确认删除「${row.name}」？`)) return;
    try {
      await http.delete(`/admin/companies/${row.id}`);
      toast.success('已删除');
      await load();
    } catch (err) {
      toast.error(getApiErrorMessage(err, '删除失败'));
    }
  };

  return (
    <div className="space-y-4">
      <PageHeader
        title="公司管理"
        description="多公司招聘配置；存在职位的公司禁止删除。"
        actions={<Button size="sm" onClick={openCreate}><Plus className="mr-1 h-4 w-4" />新增公司</Button>}
      />

      <Card className="border-border/80 shadow-none">
        <CardContent className="space-y-3 p-3">
          <div className="flex gap-2">
            <Input className="max-w-xs" placeholder="搜索公司名称 / 联系人" value={keyword} onChange={(e) => setKeyword(e.target.value)} onKeyDown={(e) => { if (e.key === 'Enter') setPage(1); }} />
            <Button variant="outline" onClick={() => { setPage(1); void load(); }}>搜索</Button>
          </div>

          {loading ? <LoadingBlock /> : rows.length === 0 ? <EmptyState title="暂无公司" /> : (
            <>
              <div className="overflow-x-auto rounded-lg border border-border">
                <Table>
                  <TableHeader>
                    <TableRow>
                      <TableHead>公司</TableHead>
                      <TableHead>联系人</TableHead>
                      <TableHead>联系电话</TableHead>
                      <TableHead>地址</TableHead>
                      <TableHead>职位数</TableHead>
                      <TableHead>状态</TableHead>
                      <TableHead className="text-right">操作</TableHead>
                    </TableRow>
                  </TableHeader>
                  <TableBody>
                    {rows.map((row) => (
                      <TableRow key={row.id}>
                        <TableCell>
                          <div className="text-sm font-medium">{row.name}</div>
                          <div className="text-[11px] text-muted-foreground">{row.credit_code || '-'}</div>
                        </TableCell>
                        <TableCell className="text-xs">{row.contact_name || '-'}</TableCell>
                        <TableCell className="text-xs">{row.contact_phone || '-'}</TableCell>
                        <TableCell className="max-w-[220px] truncate text-xs text-muted-foreground">{row.address || '-'}</TableCell>
                        <TableCell className="text-sm tabular-nums">{row.job_count}</TableCell>
                        <TableCell><StatusBadge value={row.status} label={row.status === 'active' ? '启用' : '禁用'} /></TableCell>
                        <TableCell>
                          <div className="flex justify-end gap-1">
                            <Button size="sm" variant="ghost" onClick={() => openEdit(row)}><Pencil className="h-4 w-4" /></Button>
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
        <DialogContent className="sm:max-w-lg">
          <DialogHeader><DialogTitle>{editing ? '编辑公司' : '新增公司'}</DialogTitle></DialogHeader>
          <div className="grid gap-3 sm:grid-cols-2">
            <div className="sm:col-span-2"><Label className="mb-1 block text-xs">公司名称 *</Label><Input value={form.name} onChange={(e) => setForm({ ...form, name: e.target.value })} /></div>
            <div><Label className="mb-1 block text-xs">统一社会信用代码</Label><Input value={form.creditCode} onChange={(e) => setForm({ ...form, creditCode: e.target.value })} /></div>
            <div><Label className="mb-1 block text-xs">联系人</Label><Input value={form.contactName} onChange={(e) => setForm({ ...form, contactName: e.target.value })} /></div>
            <div><Label className="mb-1 block text-xs">联系电话</Label><Input value={form.contactPhone} onChange={(e) => setForm({ ...form, contactPhone: e.target.value })} /></div>
            <div><Label className="mb-1 block text-xs">状态</Label>
              <select className="h-10 w-full rounded-md border border-input bg-background px-3 text-sm" value={form.status} onChange={(e) => setForm({ ...form, status: e.target.value })}>
                <option value="active">启用</option><option value="disabled">禁用</option>
              </select>
            </div>
            <div className="sm:col-span-2"><Label className="mb-1 block text-xs">地址</Label><Input value={form.address} onChange={(e) => setForm({ ...form, address: e.target.value })} /></div>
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
