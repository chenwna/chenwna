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
import { Checkbox } from '@/components/ui/checkbox';
import { Input } from '@/components/ui/input';
import { Label } from '@/components/ui/label';
import { Table, TableBody, TableCell, TableHead, TableHeader, TableRow } from '@/components/ui/table';
import { Dialog, DialogContent, DialogFooter, DialogHeader, DialogTitle } from '@/components/ui/dialog';
import { toast } from 'sonner';

interface UserRow {
  id: string;
  miaoda_user_id: string;
  name: string;
  account: string | null;
  phone: string | null;
  email: string | null;
  company_id: string | null;
  company_name: string | null;
  status: string;
  role_names: string[];
  role_ids: string[];
  last_login_at: string | null;
}

interface RoleOption { id: string; name: string; code: string }

export default function Users() {
  const [rows, setRows] = useState<UserRow[]>([]);
  const [total, setTotal] = useState(0);
  const [page, setPage] = useState(1);
  const [keyword, setKeyword] = useState('');
  const [loading, setLoading] = useState(true);
  const [roles, setRoles] = useState<RoleOption[]>([]);
  const [companies, setCompanies] = useState<{ id: string; name: string }[]>([]);
  const [open, setOpen] = useState(false);
  const [editing, setEditing] = useState<UserRow | null>(null);
  const [form, setForm] = useState({
    platformUserId: '', name: '', account: '', phone: '', email: '', companyId: 'none',
    roleIds: [] as string[], scopeCompanyId: 'none', status: 'active',
  });
  const [busy, setBusy] = useState(false);

  const load = useCallback(async () => {
    setLoading(true);
    try {
      const res = await http.get('/admin/users', { params: { page, pageSize: 20, keyword: keyword || undefined } });
      setRows(res.data.items || []);
      setTotal(res.data.total || 0);
    } catch (err) {
      toast.error(getApiErrorMessage(err, '加载用户失败'));
    } finally {
      setLoading(false);
    }
  }, [page, keyword]);

  useEffect(() => { void load(); }, [load]);
  useEffect(() => {
    http.get('/admin/roles').then((res) => setRoles(res.data || [])).catch(() => undefined);
    http.get('/admin/companies', { params: { pageSize: 100 } }).then((res) => setCompanies(res.data.items || [])).catch(() => undefined);
  }, []);

  const openCreate = () => {
    setEditing(null);
    setForm({ platformUserId: '', name: '', account: '', phone: '', email: '', companyId: 'none', roleIds: [], scopeCompanyId: 'none', status: 'active' });
    setOpen(true);
  };

  const openEdit = (row: UserRow) => {
    setEditing(row);
    setForm({
      platformUserId: row.miaoda_user_id, name: row.name, account: row.account || '', phone: row.phone || '',
      email: row.email || '', companyId: row.company_id || 'none', roleIds: row.role_ids, scopeCompanyId: 'none', status: row.status,
    });
    setOpen(true);
  };

  const save = async () => {
    if (!form.platformUserId.trim() || !form.name.trim()) { toast.error('平台用户 ID 与姓名必填'); return; }
    setBusy(true);
    try {
      const payload = {
        platformUserId: form.platformUserId,
        name: form.name,
        account: form.account || undefined,
        phone: form.phone || undefined,
        email: form.email || undefined,
        companyId: form.companyId === 'none' ? null : form.companyId,
        roleIds: form.roleIds,
        scopeCompanyId: form.scopeCompanyId === 'none' ? null : form.scopeCompanyId,
        status: form.status,
      };
      if (editing) await http.patch(`/admin/users/${editing.id}`, payload);
      else await http.post('/admin/users', payload);
      toast.success('保存成功');
      setOpen(false);
      await load();
    } catch (err) {
      toast.error(getApiErrorMessage(err, '保存失败'));
    } finally {
      setBusy(false);
    }
  };

  const remove = async (row: UserRow) => {
    if (!window.confirm(`确认停用并软删除「${row.name}」？`)) return;
    try {
      await http.delete(`/admin/users/${row.id}`);
      toast.success('已软删除');
      await load();
    } catch (err) {
      toast.error(getApiErrorMessage(err, '删除失败'));
    }
  };

  return (
    <div className="space-y-4">
      <PageHeader
        title="用户管理"
        description="新增用户 = 平台已有账号 + 应用角色；不创建平台账号。"
        actions={<Button size="sm" onClick={openCreate}><Plus className="mr-1 h-4 w-4" />新增用户</Button>}
      />

      <Card className="border-border/80 shadow-none">
        <CardContent className="space-y-3 p-3">
          <div className="flex gap-2">
            <Input className="max-w-xs" placeholder="搜索姓名 / 账号 / 平台 ID" value={keyword} onChange={(e) => setKeyword(e.target.value)} onKeyDown={(e) => { if (e.key === 'Enter') setPage(1); }} />
            <Button variant="outline" onClick={() => { setPage(1); void load(); }}>搜索</Button>
          </div>
          {loading ? <LoadingBlock /> : rows.length === 0 ? <EmptyState title="暂无用户" /> : (
            <>
              <div className="overflow-x-auto rounded-lg border border-border">
                <Table>
                  <TableHeader>
                    <TableRow>
                      <TableHead>姓名</TableHead>
                      <TableHead>平台 ID</TableHead>
                      <TableHead>公司</TableHead>
                      <TableHead>角色</TableHead>
                      <TableHead>状态</TableHead>
                      <TableHead>最后登录</TableHead>
                      <TableHead className="text-right">操作</TableHead>
                    </TableRow>
                  </TableHeader>
                  <TableBody>
                    {rows.map((row) => (
                      <TableRow key={row.id}>
                        <TableCell>
                          <div className="text-sm font-medium">{row.name}</div>
                          <div className="text-[11px] text-muted-foreground">{row.account || '-'}</div>
                        </TableCell>
                        <TableCell className="font-mono text-[11px]">{row.miaoda_user_id}</TableCell>
                        <TableCell className="text-xs">{row.company_name || '-'}</TableCell>
                        <TableCell className="text-xs">{row.role_names.join(' / ') || '未分配'}</TableCell>
                        <TableCell><StatusBadge value={row.status} label={row.status === 'active' ? '启用' : row.status === 'disabled' ? '禁用' : '已删除'} /></TableCell>
                        <TableCell className="text-xs text-muted-foreground">{row.last_login_at ? new Date(row.last_login_at).toLocaleString('zh-CN') : '-'}</TableCell>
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
        <DialogContent className="max-h-[85vh] overflow-y-auto sm:max-w-lg">
          <DialogHeader><DialogTitle>{editing ? '编辑用户' : '新增用户'}</DialogTitle></DialogHeader>
          <div className="grid gap-3 sm:grid-cols-2">
            <div><Label className="mb-1 block text-xs">平台用户 ID *</Label><Input value={form.platformUserId} disabled={Boolean(editing)} onChange={(e) => setForm({ ...form, platformUserId: e.target.value })} placeholder="妙搭平台 user_id" /></div>
            <div><Label className="mb-1 block text-xs">姓名 *</Label><Input value={form.name} onChange={(e) => setForm({ ...form, name: e.target.value })} /></div>
            <div><Label className="mb-1 block text-xs">账号</Label><Input value={form.account} onChange={(e) => setForm({ ...form, account: e.target.value })} /></div>
            <div><Label className="mb-1 block text-xs">手机号</Label><Input value={form.phone} onChange={(e) => setForm({ ...form, phone: e.target.value })} /></div>
            <div className="sm:col-span-2"><Label className="mb-1 block text-xs">邮箱</Label><Input value={form.email} onChange={(e) => setForm({ ...form, email: e.target.value })} /></div>
            <div><Label className="mb-1 block text-xs">归属公司</Label>
              <select className="h-10 w-full rounded-md border border-input bg-background px-3 text-sm" value={form.companyId} onChange={(e) => setForm({ ...form, companyId: e.target.value })}>
                <option value="none">不限定</option>
                {companies.map((c) => <option key={c.id} value={c.id}>{c.name}</option>)}
              </select>
            </div>
            <div><Label className="mb-1 block text-xs">数据范围公司</Label>
              <select className="h-10 w-full rounded-md border border-input bg-background px-3 text-sm" value={form.scopeCompanyId} onChange={(e) => setForm({ ...form, scopeCompanyId: e.target.value })}>
                <option value="none">全部公司</option>
                {companies.map((c) => <option key={c.id} value={c.id}>{c.name}</option>)}
              </select>
            </div>
            <div><Label className="mb-1 block text-xs">状态</Label>
              <select className="h-10 w-full rounded-md border border-input bg-background px-3 text-sm" value={form.status} onChange={(e) => setForm({ ...form, status: e.target.value })}>
                <option value="active">启用</option><option value="disabled">禁用</option>
              </select>
            </div>
            <div className="sm:col-span-2">
              <Label className="mb-1 block text-xs">应用角色</Label>
              <div className="flex flex-wrap gap-3 rounded-lg border border-border p-3">
                {roles.map((role) => (
                  <label key={role.id} className="flex items-center gap-2 text-xs">
                    <Checkbox
                      checked={form.roleIds.includes(role.id)}
                      onCheckedChange={() => setForm({
                        ...form,
                        roleIds: form.roleIds.includes(role.id)
                          ? form.roleIds.filter((id) => id !== role.id)
                          : [...form.roleIds, role.id],
                      })}
                    />
                    {role.name}
                  </label>
                ))}
              </div>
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
