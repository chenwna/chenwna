import { useCallback, useEffect, useMemo, useState } from 'react';
import { Plus, Trash2, UserPlus, Users } from 'lucide-react';
import { http } from '@/lib/http';
import { getApiErrorMessage } from '@/lib/api-error';
import { PageHeader } from '@/components/common/PageHeader';
import { StatusBadge } from '@/components/common/StatusBadge';
import { LoadingBlock } from '@/components/common/EmptyState';
import { Button } from '@/components/ui/button';
import { Card, CardContent } from '@/components/ui/card';
import { Checkbox } from '@/components/ui/checkbox';
import { Input } from '@/components/ui/input';
import { Label } from '@/components/ui/label';
import { Textarea } from '@/components/ui/textarea';
import { Table, TableBody, TableCell, TableHead, TableHeader, TableRow } from '@/components/ui/table';
import { Dialog, DialogContent, DialogFooter, DialogHeader, DialogTitle } from '@/components/ui/dialog';
import { toast } from 'sonner';

interface RoleRow {
  id: string;
  code: string;
  name: string;
  description: string | null;
  is_system: number;
  status: string;
  member_count: number;
  permission_codes: string[];
}

interface PermissionRow {
  id: string;
  code: string;
  name: string;
  module: string;
  sort: number;
}

interface MemberRow {
  id: string;
  user_id: string;
  name: string;
  account: string | null;
  scope_company_id: string | null;
  scope_company_name: string | null;
}

export default function Roles() {
  const [roles, setRoles] = useState<RoleRow[]>([]);
  const [permissions, setPermissions] = useState<PermissionRow[]>([]);
  const [users, setUsers] = useState<{ id: string; name: string; account: string | null }[]>([]);
  const [companies, setCompanies] = useState<{ id: string; name: string }[]>([]);
  const [loading, setLoading] = useState(true);
  const [roleOpen, setRoleOpen] = useState(false);
  const [editing, setEditing] = useState<RoleRow | null>(null);
  const [roleForm, setRoleForm] = useState({ code: '', name: '', description: '', status: 'active' });
  const [permTarget, setPermTarget] = useState<RoleRow | null>(null);
  const [permCodes, setPermCodes] = useState<string[]>([]);
  const [membersTarget, setMembersTarget] = useState<RoleRow | null>(null);
  const [members, setMembers] = useState<MemberRow[]>([]);
  const [memberForm, setMemberForm] = useState({ userId: '', scopeCompanyId: 'none' });
  const [busy, setBusy] = useState(false);

  const load = useCallback(async () => {
    setLoading(true);
    try {
      const [roleRes, permRes] = await Promise.all([
        http.get('/admin/roles'),
        http.get('/admin/permissions'),
      ]);
      setRoles(roleRes.data || []);
      setPermissions(permRes.data || []);
    } catch (err) {
      toast.error(getApiErrorMessage(err, '加载角色失败'));
    } finally {
      setLoading(false);
    }
  }, []);

  useEffect(() => {
    void load();
    http.get('/admin/users', { params: { pageSize: 100 } }).then((res) => setUsers(res.data.items || [])).catch(() => undefined);
    http.get('/admin/companies', { params: { pageSize: 100 } }).then((res) => setCompanies(res.data.items || [])).catch(() => undefined);
  }, [load]);

  const permissionMap = useMemo(() => new Map(permissions.map((p) => [p.code, p])), [permissions]);
  const modules = useMemo(() => {
    const map = new Map<string, PermissionRow[]>();
    for (const p of permissions) {
      const list = map.get(p.module) || [];
      list.push(p);
      map.set(p.module, list);
    }
    return [...map.entries()];
  }, [permissions]);

  const saveRole = async () => {
    if (!roleForm.name.trim() || (!editing && !roleForm.code.trim())) { toast.error('角色编码与名称必填'); return; }
    setBusy(true);
    try {
      if (editing) await http.patch(`/admin/roles/${editing.id}`, roleForm);
      else await http.post('/admin/roles', roleForm);
      toast.success('保存成功');
      setRoleOpen(false);
      await load();
    } catch (err) {
      toast.error(getApiErrorMessage(err, '保存失败'));
    } finally {
      setBusy(false);
    }
  };

  const removeRole = async (role: RoleRow) => {
    if (!window.confirm(`确认删除角色「${role.name}」？`)) return;
    try {
      await http.delete(`/admin/roles/${role.id}`);
      toast.success('已删除');
      await load();
    } catch (err) {
      toast.error(getApiErrorMessage(err, '删除失败'));
    }
  };

  const openPermissions = (role: RoleRow) => {
    setPermTarget(role);
    setPermCodes([...role.permission_codes]);
  };

  const savePermissions = async () => {
    if (!permTarget) return;
    setBusy(true);
    try {
      const ids = permCodes.map((code) => permissionMap.get(code)?.id).filter(Boolean);
      await http.put(`/admin/roles/${permTarget.id}/permissions`, { permissionIds: ids });
      toast.success('权限已保存');
      setPermTarget(null);
      await load();
    } catch (err) {
      toast.error(getApiErrorMessage(err, '保存失败'));
    } finally {
      setBusy(false);
    }
  };

  const openMembers = async (role: RoleRow) => {
    setMembersTarget(role);
    try {
      const res = await http.get(`/admin/roles/${role.id}/members`);
      setMembers(res.data || []);
    } catch (err) {
      toast.error(getApiErrorMessage(err, '加载成员失败'));
    }
  };

  const addMember = async () => {
    if (!membersTarget || !memberForm.userId) { toast.error('请选择用户'); return; }
    setBusy(true);
    try {
      await http.post('/admin/user-roles', {
        userId: memberForm.userId,
        roleId: membersTarget.id,
        scopeCompanyId: memberForm.scopeCompanyId === 'none' ? null : memberForm.scopeCompanyId,
      });
      toast.success('成员已添加');
      setMemberForm({ userId: '', scopeCompanyId: 'none' });
      await openMembers(membersTarget);
      await load();
    } catch (err) {
      toast.error(getApiErrorMessage(err, '添加失败'));
    } finally {
      setBusy(false);
    }
  };

  const removeMember = async (member: MemberRow) => {
    if (!window.confirm(`确认移除成员「${member.name}」的该角色？`)) return;
    try {
      await http.delete(`/admin/user-roles/${member.id}`);
      toast.success('已移除');
      if (membersTarget) await openMembers(membersTarget);
      await load();
    } catch (err) {
      toast.error(getApiErrorMessage(err, '移除失败'));
    }
  };

  return (
    <div className="space-y-4">
      <PageHeader
        title="角色与权限"
        description="系统角色不可删除；权限按模块分组勾选，数据范围可限定到公司。"
        actions={<Button size="sm" onClick={() => { setEditing(null); setRoleForm({ code: '', name: '', description: '', status: 'active' }); setRoleOpen(true); }}><Plus className="mr-1 h-4 w-4" />新建角色</Button>}
      />

      <Card className="border-border/80 shadow-none">
        <CardContent className="p-3">
          {loading ? <LoadingBlock /> : (
            <div className="overflow-x-auto rounded-lg border border-border">
              <Table>
                <TableHeader>
                  <TableRow>
                    <TableHead>角色</TableHead>
                    <TableHead>编码</TableHead>
                    <TableHead>说明</TableHead>
                    <TableHead>权限数</TableHead>
                    <TableHead>成员数</TableHead>
                    <TableHead>状态</TableHead>
                    <TableHead className="text-right">操作</TableHead>
                  </TableRow>
                </TableHeader>
                <TableBody>
                  {roles.map((role) => (
                    <TableRow key={role.id}>
                      <TableCell>
                        <div className="text-sm font-medium">{role.name}{role.is_system ? <span className="ml-1 rounded bg-slate-100 px-1 text-[10px] text-slate-500">系统</span> : null}</div>
                      </TableCell>
                      <TableCell className="font-mono text-[11px]">{role.code}</TableCell>
                      <TableCell className="max-w-[240px] text-xs text-muted-foreground">{role.description || '-'}</TableCell>
                      <TableCell className="text-sm tabular-nums">{role.permission_codes.length}</TableCell>
                      <TableCell className="text-sm tabular-nums">{role.member_count}</TableCell>
                      <TableCell><StatusBadge value={role.status} label={role.status === 'active' ? '启用' : '禁用'} /></TableCell>
                      <TableCell>
                        <div className="flex justify-end gap-1">
                          <Button size="sm" variant="outline" onClick={() => openPermissions(role)}>权限</Button>
                          <Button size="sm" variant="outline" onClick={() => void openMembers(role)}><Users className="mr-1 h-3.5 w-3.5" />成员</Button>
                          <Button size="sm" variant="ghost" onClick={() => { setEditing(role); setRoleForm({ code: role.code, name: role.name, description: role.description || '', status: role.status }); setRoleOpen(true); }}>编辑</Button>
                          {!role.is_system ? <Button size="sm" variant="ghost" className="text-rose-600" onClick={() => void removeRole(role)}><Trash2 className="h-4 w-4" /></Button> : null}
                        </div>
                      </TableCell>
                    </TableRow>
                  ))}
                </TableBody>
              </Table>
            </div>
          )}
        </CardContent>
      </Card>

      <Dialog open={roleOpen} onOpenChange={setRoleOpen}>
        <DialogContent className="sm:max-w-md">
          <DialogHeader><DialogTitle>{editing ? '编辑角色' : '新建角色'}</DialogTitle></DialogHeader>
          <div className="space-y-3">
            <div><Label className="mb-1 block text-xs">角色编码 *</Label><Input value={roleForm.code} disabled={Boolean(editing)} onChange={(e) => setRoleForm({ ...roleForm, code: e.target.value })} placeholder="如 hr_manager" /></div>
            <div><Label className="mb-1 block text-xs">角色名称 *</Label><Input value={roleForm.name} onChange={(e) => setRoleForm({ ...roleForm, name: e.target.value })} /></div>
            <div><Label className="mb-1 block text-xs">说明</Label><Textarea rows={2} value={roleForm.description} onChange={(e) => setRoleForm({ ...roleForm, description: e.target.value })} /></div>
            <div><Label className="mb-1 block text-xs">状态</Label>
              <select className="h-10 w-full rounded-md border border-input bg-background px-3 text-sm" value={roleForm.status} onChange={(e) => setRoleForm({ ...roleForm, status: e.target.value })}>
                <option value="active">启用</option><option value="disabled">禁用</option>
              </select>
            </div>
          </div>
          <DialogFooter>
            <Button variant="outline" onClick={() => setRoleOpen(false)}>取消</Button>
            <Button disabled={busy} onClick={() => void saveRole()}>{busy ? '保存中...' : '保存'}</Button>
          </DialogFooter>
        </DialogContent>
      </Dialog>

      <Dialog open={Boolean(permTarget)} onOpenChange={(o) => { if (!o) setPermTarget(null); }}>
        <DialogContent className="max-h-[85vh] overflow-y-auto sm:max-w-2xl">
          <DialogHeader><DialogTitle>{permTarget?.name} · 权限矩阵</DialogTitle></DialogHeader>
          <div className="space-y-4">
            {modules.map(([module, items]) => (
              <div key={module}>
                <div className="mb-1.5 flex items-center justify-between">
                  <div className="text-xs font-semibold">{module}</div>
                  <button
                    className="text-[11px] text-primary"
                    onClick={() => {
                      const codes = items.map((i) => i.code);
                      const allSelected = codes.every((c) => permCodes.includes(c));
                      setPermCodes(allSelected ? permCodes.filter((c) => !codes.includes(c)) : [...new Set([...permCodes, ...codes])]);
                    }}
                  >
                    全选 / 取消
                  </button>
                </div>
                <div className="grid gap-2 rounded-lg border border-border p-3 sm:grid-cols-2">
                  {items.map((item) => (
                    <label key={item.code} className="flex items-center gap-2 text-xs">
                      <Checkbox
                        checked={permCodes.includes(item.code)}
                        onCheckedChange={() => setPermCodes((prev) => prev.includes(item.code) ? prev.filter((c) => c !== item.code) : [...prev, item.code])}
                      />
                      <span>{item.name}</span>
                      <span className="text-[10px] text-muted-foreground">{item.code}</span>
                    </label>
                  ))}
                </div>
              </div>
            ))}
          </div>
          <DialogFooter>
            <Button variant="outline" onClick={() => setPermTarget(null)}>取消</Button>
            <Button disabled={busy} onClick={() => void savePermissions()}>{busy ? '保存中...' : '保存权限'}</Button>
          </DialogFooter>
        </DialogContent>
      </Dialog>

      <Dialog open={Boolean(membersTarget)} onOpenChange={(o) => { if (!o) setMembersTarget(null); }}>
        <DialogContent className="max-h-[85vh] overflow-y-auto sm:max-w-lg">
          <DialogHeader><DialogTitle>{membersTarget?.name} · 成员管理</DialogTitle></DialogHeader>
          <div className="space-y-3">
            <div className="space-y-2">
              {members.length === 0 ? <div className="text-xs text-muted-foreground">暂无成员</div> : members.map((member) => (
                <div key={member.id} className="flex items-center justify-between rounded-lg border border-border px-3 py-2 text-xs">
                  <div>
                    <div className="font-medium">{member.name}</div>
                    <div className="text-muted-foreground">{member.account || '-'} · 数据范围：{member.scope_company_name || '全部公司'}</div>
                  </div>
                  <Button size="sm" variant="ghost" className="text-rose-600" onClick={() => void removeMember(member)}><Trash2 className="h-4 w-4" /></Button>
                </div>
              ))}
            </div>
            <div className="rounded-lg border border-dashed border-border p-3">
              <div className="mb-2 flex items-center gap-1 text-xs font-medium"><UserPlus className="h-4 w-4" />添加成员</div>
              <div className="grid gap-2 sm:grid-cols-2">
                <select className="h-10 rounded-md border border-input bg-background px-3 text-sm" value={memberForm.userId} onChange={(e) => setMemberForm({ ...memberForm, userId: e.target.value })}>
                  <option value="">选择用户</option>
                  {users.map((u) => <option key={u.id} value={u.id}>{u.name}（{u.account || '无账号'}）</option>)}
                </select>
                <select className="h-10 rounded-md border border-input bg-background px-3 text-sm" value={memberForm.scopeCompanyId} onChange={(e) => setMemberForm({ ...memberForm, scopeCompanyId: e.target.value })}>
                  <option value="none">全部公司</option>
                  {companies.map((c) => <option key={c.id} value={c.id}>{c.name}</option>)}
                </select>
              </div>
              <Button size="sm" className="mt-2 w-full" disabled={busy} onClick={() => void addMember()}>添加</Button>
            </div>
          </div>
          <DialogFooter><Button variant="outline" onClick={() => setMembersTarget(null)}>关闭</Button></DialogFooter>
        </DialogContent>
      </Dialog>
    </div>
  );
}
