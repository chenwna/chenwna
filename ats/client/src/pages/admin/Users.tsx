import { useCallback, useEffect, useState } from 'react';
import { Pencil, Plus, Search, Trash2, UserCog, UsersRound } from 'lucide-react';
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

const blank = {
  miaodaUserId: '',
  name: '',
  account: '',
  phone: '',
  email: '',
  companyId: '',
  status: 'active',
  roleIds: [] as string[],
};

export default function UsersPage() {
  const { can, me } = useAuth();
  const isSystemAdmin = Boolean(
    me?.roleCodes.some((code) => ['admin', 'sys_admin', 'super_admin', 'system_admin'].includes(code)),
  );
  const [items, setItems] = useState<AnyRecord[]>([]);
  const [roles, setRoles] = useState<AnyRecord[]>([]);
  const [companies, setCompanies] = useState<AnyRecord[]>([]);
  const [loading, setLoading] = useState(true);
  const [keyword, setKeyword] = useState('');
  const [open, setOpen] = useState(false);
  const [editing, setEditing] = useState<AnyRecord | null>(null);
  const [form, setForm] = useState(blank);
  const [saving, setSaving] = useState(false);

  const load = useCallback(async () => {
    setLoading(true);
    try {
      const res = await http.get('/admin/users');
      setItems(normalizeList(res.data));
    } catch (error) {
      toast.error(getApiErrorMessage(error, '用户列表加载失败'));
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
        const [roleRes, companyRes] = await Promise.all([http.get('/admin/roles'), http.get('/admin/companies')]);
        setRoles(normalizeList(roleRes.data));
        setCompanies(normalizeList(companyRes.data));
      } catch {
        // ignore
      }
    };
    void fetchOptions();
  }, []);

  const filtered = items.filter((item) => {
    if (!keyword) return true;
    const text = [item.name, item.account, item.email, item.phone, item.miaodaUserId].filter(Boolean).join(' ').toLowerCase();
    return text.includes(keyword.toLowerCase());
  });

  const openCreate = () => {
    setEditing(null);
    setForm(blank);
    setOpen(true);
  };

  const openEdit = (item: AnyRecord) => {
    setEditing(item);
    setForm({
      miaodaUserId: item.miaodaUserId ?? item.miaoda_user_id ?? '',
      name: item.name ?? '',
      account: item.account ?? '',
      phone: item.phone ?? '',
      email: item.email ?? '',
      companyId: item.companyId ?? item.company_id ?? '',
      status: item.status ?? 'active',
      roleIds: Array.isArray(item.roleIds) ? item.roleIds : Array.isArray(item.role_ids) ? item.role_ids : [],
    });
    setOpen(true);
  };

  const toggleRole = (roleId: string) => {
    setForm((prev) => ({
      ...prev,
      roleIds: prev.roleIds.includes(roleId)
        ? prev.roleIds.filter((id) => id !== roleId)
        : [...prev.roleIds, roleId],
    }));
  };

  const submit = async () => {
    if (!form.miaodaUserId.trim() || !form.name.trim()) {
      toast.warning('请填写平台用户 ID 与姓名');
      return;
    }
    setSaving(true);
    try {
      const payload = {
        miaodaUserId: form.miaodaUserId.trim(),
        name: form.name.trim(),
        account: form.account || undefined,
        phone: form.phone || undefined,
        email: form.email || undefined,
        companyId: form.companyId && form.companyId !== 'all' ? form.companyId : undefined,
        status: form.status,
        roleIds: form.roleIds,
      };
      if (editing) await http.patch(`/admin/users/${editing.id}`, payload);
      else await http.post('/admin/users', payload);
      toast.success(editing ? '用户信息已更新' : '用户已创建');
      setOpen(false);
      await load();
    } catch (error) {
      toast.error(getApiErrorMessage(error, '保存失败'));
    } finally {
      setSaving(false);
    }
  };

  const remove = async (item: AnyRecord) => {
    if (!window.confirm(`确认删除用户「${item.name}」？该操作会移除其应用角色。`)) return;
    try {
      await http.delete(`/admin/users/${item.id}`);
      toast.success('用户已删除');
      await load();
    } catch (error) {
      toast.error(getApiErrorMessage(error, '删除失败'));
    }
  };

  return (
    <div className="space-y-5">
      <PageHeader
        title="用户管理"
        description="管理应用内用户、平台账号绑定与角色分配"
        actions={
          can('user.manage') ? <Button onClick={openCreate}><Plus className="size-4" /> 新增用户</Button> : null
        }
      />

      <Card>
        <CardContent className="space-y-4 p-4">
          <div className="flex flex-wrap items-center justify-between gap-3">
            <div className="relative w-full max-w-sm">
              <Search className="absolute left-3 top-1/2 size-4 -translate-y-1/2 text-muted-foreground" />
              <Input className="pl-9" value={keyword} onChange={(event) => setKeyword(event.target.value)} placeholder="搜索姓名 / 账号 / 邮箱" />
            </div>
            <Badge variant="secondary">共 {items.length} 位用户</Badge>
          </div>

          {loading ? (
            <LoadingBlock />
          ) : filtered.length === 0 ? (
            <EmptyState
              title="暂无用户"
              description="新增用户即绑定平台已有账号并分配应用角色"
              action={can('user.manage') ? <Button variant="outline" onClick={openCreate}>新增用户</Button> : null}
            />
          ) : (
            <Table>
              <TableHeader>
                <TableRow>
                  <TableHead>姓名 / 账号</TableHead>
                  <TableHead>平台用户 ID</TableHead>
                  <TableHead>联系方式</TableHead>
                  <TableHead>归属公司</TableHead>
                  <TableHead>角色</TableHead>
                  <TableHead>状态</TableHead>
                  <TableHead>最近登录</TableHead>
                  <TableHead className="text-right">操作</TableHead>
                </TableRow>
              </TableHeader>
              <TableBody>
                {filtered.map((item) => {
                  const roleNames: string[] = Array.isArray(item.roleNames)
                    ? item.roleNames
                    : Array.isArray(item.role_names)
                      ? item.role_names
                      : [];
                  const roleIds: string[] = Array.isArray(item.roleIds) ? item.roleIds : item.role_ids ?? [];
                  return (
                    <TableRow key={item.id}>
                      <TableCell>
                        <div className="flex items-center gap-2 font-medium">
                          <UsersRound className="size-4 text-muted-foreground" />
                          {item.name}
                        </div>
                        <div className="text-xs text-muted-foreground">{item.account || '—'}</div>
                      </TableCell>
                      <TableCell className="font-mono text-xs">{item.miaodaUserId ?? item.miaoda_user_id ?? '—'}</TableCell>
                      <TableCell>
                        <div className="text-sm">{item.email || '—'}</div>
                        <div className="text-xs text-muted-foreground">{item.phone || ''}</div>
                      </TableCell>
                      <TableCell>{companies.find((company) => company.id === (item.companyId ?? item.company_id))?.name ?? '—'}</TableCell>
                      <TableCell>
                        <div className="flex flex-wrap gap-1">
                          {roleNames.length > 0 ? (
                            roleNames.map((name: string) => <Badge key={name} variant="outline" className="font-normal">{name}</Badge>)
                          ) : roleIds.length > 0 ? (
                            roleIds.map((id) => (
                              <Badge key={id} variant="outline" className="font-normal">
                                {roles.find((role) => role.id === id)?.name ?? id}
                              </Badge>
                            ))
                          ) : (
                            <span className="text-muted-foreground">未分配</span>
                          )}
                        </div>
                      </TableCell>
                      <TableCell>
                        <Badge variant={item.status === 'active' ? 'default' : 'secondary'}>
                          {item.status === 'active' ? '启用' : '停用'}
                        </Badge>
                      </TableCell>
                      <TableCell className="text-muted-foreground">{fmtDateTime(item.lastLoginAt ?? item.last_login_at)}</TableCell>
                      <TableCell>
                        <div className="flex justify-end gap-1">
                          <Button variant="ghost" size="sm" disabled={!can('user.manage')} onClick={() => openEdit(item)}>
                            <Pencil className="size-4" />
                          </Button>
                          <Button
                            variant="ghost"
                            size="sm"
                            className="text-destructive"
                            disabled={!can('user.manage') || item.miaodaUserId === 'u-admin'}
                            onClick={() => void remove(item)}
                          >
                            <Trash2 className="size-4" />
                          </Button>
                        </div>
                      </TableCell>
                    </TableRow>
                  );
                })}
              </TableBody>
            </Table>
          )}
        </CardContent>
      </Card>

      <Dialog open={open} onOpenChange={setOpen}>
        <DialogContent className="max-w-2xl">
          <DialogHeader>
            <DialogTitle>{editing ? '编辑用户' : '新增用户'}</DialogTitle>
            <DialogDescription>
              平台账号需先在妙搭登录，再通过平台用户 ID 绑定到应用。{isSystemAdmin ? '' : '仅系统管理员可调整角色。'}
            </DialogDescription>
          </DialogHeader>
          <div className="grid max-h-[65vh] gap-4 overflow-y-auto pr-1 sm:grid-cols-2">
            <div className="space-y-1.5">
              <Label>平台用户 ID *</Label>
              <div className="relative">
                <UserCog className="absolute left-3 top-1/2 size-4 -translate-y-1/2 text-muted-foreground" />
                <Input className="pl-9 font-mono" value={form.miaodaUserId} onChange={(event) => setForm((prev) => ({ ...prev, miaodaUserId: event.target.value }))} placeholder="妙搭用户 ID" />
              </div>
            </div>
            <div className="space-y-1.5">
              <Label>姓名 *</Label>
              <Input value={form.name} onChange={(event) => setForm((prev) => ({ ...prev, name: event.target.value }))} />
            </div>
            <div className="space-y-1.5">
              <Label>账号</Label>
              <Input value={form.account} onChange={(event) => setForm((prev) => ({ ...prev, account: event.target.value }))} />
            </div>
            <div className="space-y-1.5">
              <Label>状态</Label>
              <Select value={form.status} onValueChange={(value) => setForm((prev) => ({ ...prev, status: value }))}>
                <SelectTrigger className="w-full"><SelectValue /></SelectTrigger>
                <SelectContent>
                  <SelectItem value="active">启用</SelectItem>
                  <SelectItem value="inactive">停用</SelectItem>
                </SelectContent>
              </Select>
            </div>
            <div className="space-y-1.5">
              <Label>手机号</Label>
              <Input value={form.phone} onChange={(event) => setForm((prev) => ({ ...prev, phone: event.target.value }))} />
            </div>
            <div className="space-y-1.5">
              <Label>邮箱</Label>
              <Input value={form.email} onChange={(event) => setForm((prev) => ({ ...prev, email: event.target.value }))} />
            </div>
            <div className="space-y-1.5 sm:col-span-2">
              <Label>公司范围</Label>
              <Select value={form.companyId} onValueChange={(value) => setForm((prev) => ({ ...prev, companyId: value }))}>
                <SelectTrigger className="w-full"><SelectValue placeholder="全部公司（不限）" /></SelectTrigger>
                <SelectContent>
                  <SelectItem value="all">全部公司（不限）</SelectItem>
                  {companies.map((company) => <SelectItem key={company.id} value={company.id}>{company.name}</SelectItem>)}
                </SelectContent>
              </Select>
            </div>
            <div className="space-y-2 sm:col-span-2">
              <Label>角色（可多选）</Label>
              <div className="grid gap-2 rounded-md border p-3 sm:grid-cols-2">
                {roles.length === 0 ? (
                  <p className="text-xs text-muted-foreground">暂无角色</p>
                ) : (
                  roles.map((role) => (
                    <label key={role.id} className="flex cursor-pointer items-start gap-2 text-sm">
                      <Checkbox
                        className="mt-0.5"
                        checked={form.roleIds.includes(role.id)}
                        onCheckedChange={() => toggleRole(role.id)}
                        disabled={!isSystemAdmin}
                      />
                      <span>
                        <span className="font-medium">{role.name}</span>
                        <span className="ml-1 text-xs text-muted-foreground">{role.code}</span>
                      </span>
                    </label>
                  ))
                )}
              </div>
            </div>
          </div>
          <DialogFooter>
            <Button variant="ghost" onClick={() => setOpen(false)}>取消</Button>
            <Button onClick={() => void submit()} disabled={saving}>{saving ? '保存中…' : '保存用户'}</Button>
          </DialogFooter>
        </DialogContent>
      </Dialog>
    </div>
  );
}
