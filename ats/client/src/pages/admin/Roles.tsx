import { useCallback, useEffect, useMemo, useState } from 'react';
import { Pencil, Plus, ShieldCheck, Trash2, UserPlus, Users } from 'lucide-react';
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
import { Separator } from '@/components/ui/separator';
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
import { useAuth } from '@/lib/auth';

type AnyRecord = Record<string, any>;

const normalizeList = (raw: any): AnyRecord[] => {
  if (Array.isArray(raw)) return raw;
  const items = raw?.items ?? raw?.list ?? raw?.rows ?? raw?.data ?? [];
  return Array.isArray(items) ? items : [];
};

const blankRole = { code: '', name: '', description: '' };

export default function Roles() {
  const { can } = useAuth();
  const [roles, setRoles] = useState<AnyRecord[]>([]);
  const [permissions, setPermissions] = useState<AnyRecord[]>([]);
  const [users, setUsers] = useState<AnyRecord[]>([]);
  const [companies, setCompanies] = useState<AnyRecord[]>([]);
  const [loading, setLoading] = useState(true);
  const [saving, setSaving] = useState(false);

  const [roleOpen, setRoleOpen] = useState(false);
  const [editing, setEditing] = useState<AnyRecord | null>(null);
  const [roleForm, setRoleForm] = useState(blankRole);

  const [permRole, setPermRole] = useState<AnyRecord | null>(null);
  const [permIds, setPermIds] = useState<string[]>([]);

  const [memberRole, setMemberRole] = useState<AnyRecord | null>(null);
  const [members, setMembers] = useState<AnyRecord[]>([]);
  const [membersLoading, setMembersLoading] = useState(false);
  const [newMember, setNewMember] = useState({ userId: '', scopeCompanyId: 'all' });

  const load = useCallback(async () => {
    setLoading(true);
    try {
      const res = await http.get('/admin/roles');
      setRoles(normalizeList(res.data));
    } catch (error) {
      toast.error(getApiErrorMessage(error, '角色列表加载失败'));
      setRoles([]);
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
        const [permissionRes, userRes, companyRes] = await Promise.all([
          http.get('/admin/permissions'),
          http.get('/admin/users'),
          http.get('/admin/companies'),
        ]);
        setPermissions(normalizeList(permissionRes.data));
        setUsers(normalizeList(userRes.data));
        setCompanies(normalizeList(companyRes.data));
      } catch {
        // ignore
      }
    };
    void fetchOptions();
  }, []);

  const permissionGroups = useMemo(() => {
    const groups = new Map<string, AnyRecord[]>();
    permissions.forEach((permission) => {
      const module = permission.module ?? '其他';
      const list = groups.get(module) ?? [];
      list.push(permission);
      groups.set(module, list);
    });
    return Array.from(groups.entries());
  }, [permissions]);

  const openCreate = () => {
    setEditing(null);
    setRoleForm(blankRole);
    setRoleOpen(true);
  };

  const openEdit = (role: AnyRecord) => {
    setEditing(role);
    setRoleForm({ code: role.code ?? '', name: role.name ?? '', description: role.description ?? '' });
    setRoleOpen(true);
  };

  const submitRole = async () => {
    if (!roleForm.code.trim() || !roleForm.name.trim()) {
      toast.warning('请填写角色编码与名称');
      return;
    }
    setSaving(true);
    try {
      const payload = { code: roleForm.code.trim(), name: roleForm.name.trim(), description: roleForm.description || undefined };
      if (editing) await http.patch(`/admin/roles/${editing.id}`, payload);
      else await http.post('/admin/roles', payload);
      toast.success(editing ? '角色已更新' : '角色已创建');
      setRoleOpen(false);
      await load();
    } catch (error) {
      toast.error(getApiErrorMessage(error, '保存失败'));
    } finally {
      setSaving(false);
    }
  };

  const removeRole = async (role: AnyRecord) => {
    const isSystem = Boolean(role.isSystem ?? role.is_system);
    if (isSystem) {
      toast.warning('系统内置角色不可删除');
      return;
    }
    if (!window.confirm(`确认删除角色「${role.name}」？`)) return;
    try {
      await http.delete(`/admin/roles/${role.id}`);
      toast.success('角色已删除');
      await load();
    } catch (error) {
      toast.error(getApiErrorMessage(error, '删除失败：该角色可能仍有关联成员'));
    }
  };

  const openPermissions = (role: AnyRecord) => {
    setPermRole(role);
    const codes: string[] = role.permissionCodes ?? role.permission_codes ?? [];
    setPermIds(permissions.filter((permission) => codes.includes(permission.code)).map((permission) => permission.id));
  };

  const togglePermission = (permissionId: string) => {
    setPermIds((prev) => (prev.includes(permissionId) ? prev.filter((id) => id !== permissionId) : [...prev, permissionId]));
  };

  const toggleModule = (modulePermissions: AnyRecord[]) => {
    const ids = modulePermissions.map((permission) => permission.id);
    const allChecked = ids.every((id) => permIds.includes(id));
    setPermIds((prev) => (allChecked ? prev.filter((id) => !ids.includes(id)) : Array.from(new Set([...prev, ...ids]))));
  };

  const savePermissions = async () => {
    if (!permRole) return;
    setSaving(true);
    try {
      await http.put(`/admin/roles/${permRole.id}/permissions`, { permissionIds: permIds });
      toast.success('权限已更新');
      setPermRole(null);
      await load();
    } catch (error) {
      toast.error(getApiErrorMessage(error, '权限保存失败'));
    } finally {
      setSaving(false);
    }
  };

  const openMembers = async (role: AnyRecord) => {
    setMemberRole(role);
    setNewMember({ userId: '', scopeCompanyId: 'all' });
    setMembersLoading(true);
    try {
      const res = await http.get(`/admin/roles/${role.id}/members`);
      setMembers(normalizeList(res.data));
    } catch (error) {
      toast.error(getApiErrorMessage(error, '成员加载失败'));
      setMembers([]);
    } finally {
      setMembersLoading(false);
    }
  };

  const addMember = async () => {
    if (!memberRole || !newMember.userId) {
      toast.warning('请选择用户');
      return;
    }
    setSaving(true);
    try {
      await http.post('/admin/user-roles', {
        userId: newMember.userId,
        roleId: memberRole.id,
        scopeCompanyId: newMember.scopeCompanyId === 'all' ? undefined : newMember.scopeCompanyId,
      });
      toast.success('成员已添加');
      setNewMember({ userId: '', scopeCompanyId: 'all' });
      await openMembers(memberRole);
      await load();
    } catch (error) {
      toast.error(getApiErrorMessage(error, '添加成员失败'));
    } finally {
      setSaving(false);
    }
  };

  const removeMember = async (member: AnyRecord) => {
    if (!window.confirm('确认移除该成员的角色？')) return;
    try {
      await http.delete(`/admin/user-roles/${member.id}`);
      toast.success('成员已移除');
      if (memberRole) await openMembers(memberRole);
      await load();
    } catch (error) {
      toast.error(getApiErrorMessage(error, '移除失败'));
    }
  };

  return (
    <div className="space-y-5">
      <PageHeader
        title="角色与权限"
        description="配置角色权限矩阵与成员分配"
        actions={
          can('role.manage') ? <Button onClick={openCreate}><Plus className="size-4" /> 新增角色</Button> : null
        }
      />

      {loading ? (
        <LoadingBlock />
      ) : roles.length === 0 ? (
        <EmptyState title="暂无角色" description="创建角色并分配权限点" />
      ) : (
        <div className="grid gap-4 md:grid-cols-2 xl:grid-cols-3">
          {roles.map((role) => {
            const isSystem = Boolean(role.isSystem ?? role.is_system);
            const permissionCount = (role.permissionCodes ?? role.permission_codes ?? []).length;
            const memberCount = role.memberCount ?? role.member_count ?? 0;
            return (
              <Card key={role.id}>
                <CardContent className="space-y-4 p-5">
                  <div className="flex items-start justify-between gap-3">
                    <div>
                      <div className="flex items-center gap-2">
                        <ShieldCheck className="size-4 text-primary" />
                        <h3 className="font-semibold">{role.name}</h3>
                        {isSystem ? <Badge variant="secondary">系统</Badge> : null}
                      </div>
                      <p className="mt-1 font-mono text-xs text-muted-foreground">{role.code}</p>
                    </div>
                    <Badge variant="outline">{memberCount} 人</Badge>
                  </div>
                  <p className="min-h-10 text-sm text-muted-foreground">{role.description || '暂无描述'}</p>
                  <div className="flex items-center gap-3 text-xs text-muted-foreground">
                    <span>权限点 {permissionCount}</span>
                    <span>成员 {memberCount}</span>
                  </div>
                  <Separator />
                  <div className="flex flex-wrap gap-2">
                    <Button size="sm" variant="outline" onClick={() => openPermissions(role)} disabled={!can('role.manage')}>
                      权限矩阵
                    </Button>
                    <Button size="sm" variant="outline" onClick={() => void openMembers(role)} disabled={!can('role.manage')}>
                      <Users className="size-4" /> 成员
                    </Button>
                    <Button size="sm" variant="ghost" onClick={() => openEdit(role)} disabled={!can('role.manage')}>
                      <Pencil className="size-4" />
                    </Button>
                    <Button size="sm" variant="ghost" className="text-destructive" onClick={() => void removeRole(role)} disabled={!can('role.manage') || isSystem}>
                      <Trash2 className="size-4" />
                    </Button>
                  </div>
                </CardContent>
              </Card>
            );
          })}
        </div>
      )}

      <Dialog open={roleOpen} onOpenChange={setRoleOpen}>
        <DialogContent>
          <DialogHeader>
            <DialogTitle>{editing ? '编辑角色' : '新增角色'}</DialogTitle>
            <DialogDescription>角色编码需唯一，权限可在创建后配置。</DialogDescription>
          </DialogHeader>
          <div className="space-y-4">
            <div className="space-y-1.5">
              <Label>角色编码 *</Label>
              <Input value={roleForm.code} onChange={(event) => setRoleForm((prev) => ({ ...prev, code: event.target.value }))} placeholder="例如 recruiter" disabled={Boolean(editing?.isSystem ?? editing?.is_system)} />
            </div>
            <div className="space-y-1.5">
              <Label>角色名称 *</Label>
              <Input value={roleForm.name} onChange={(event) => setRoleForm((prev) => ({ ...prev, name: event.target.value }))} />
            </div>
            <div className="space-y-1.5">
              <Label>描述</Label>
              <Textarea value={roleForm.description} onChange={(event) => setRoleForm((prev) => ({ ...prev, description: event.target.value }))} />
            </div>
          </div>
          <DialogFooter>
            <Button variant="ghost" onClick={() => setRoleOpen(false)}>取消</Button>
            <Button onClick={() => void submitRole()} disabled={saving}>{saving ? '保存中…' : '保存角色'}</Button>
          </DialogFooter>
        </DialogContent>
      </Dialog>

      <Dialog open={Boolean(permRole)} onOpenChange={(open) => !open && setPermRole(null)}>
        <DialogContent className="max-w-3xl">
          <DialogHeader>
            <DialogTitle>权限矩阵 · {permRole?.name}</DialogTitle>
            <DialogDescription>勾选该角色可访问的功能权限点，保存后立即生效。</DialogDescription>
          </DialogHeader>
          <div className="max-h-[60vh] space-y-5 overflow-y-auto pr-1">
            {permissionGroups.length === 0 ? (
              <p className="text-sm text-muted-foreground">暂无权限点</p>
            ) : (
              permissionGroups.map(([module, modulePermissions]) => {
                const allChecked = modulePermissions.every((permission) => permIds.includes(permission.id));
                return (
                  <div key={module} className="space-y-2">
                    <label className="flex cursor-pointer items-center gap-2 border-b pb-1.5 text-sm font-medium">
                      <Checkbox checked={allChecked} onCheckedChange={() => toggleModule(modulePermissions)} />
                      {module}
                      <Badge variant="secondary">{modulePermissions.length}</Badge>
                    </label>
                    <div className="grid gap-2 pl-6 sm:grid-cols-2">
                      {modulePermissions.map((permission) => (
                        <label key={permission.id} className="flex cursor-pointer items-start gap-2 text-sm">
                          <Checkbox
                            className="mt-0.5"
                            checked={permIds.includes(permission.id)}
                            onCheckedChange={() => togglePermission(permission.id)}
                          />
                          <span>
                            {permission.name}
                            <span className="ml-1 font-mono text-[10px] text-muted-foreground">{permission.code}</span>
                          </span>
                        </label>
                      ))}
                    </div>
                  </div>
                );
              })
            )}
          </div>
          <DialogFooter>
            <span className="mr-auto text-xs text-muted-foreground">已选 {permIds.length} 个权限点</span>
            <Button variant="ghost" onClick={() => setPermRole(null)}>取消</Button>
            <Button onClick={() => void savePermissions()} disabled={saving}>{saving ? '保存中…' : '保存权限'}</Button>
          </DialogFooter>
        </DialogContent>
      </Dialog>

      <Dialog open={Boolean(memberRole)} onOpenChange={(open) => !open && setMemberRole(null)}>
        <DialogContent className="max-w-2xl">
          <DialogHeader>
            <DialogTitle>成员管理 · {memberRole?.name}</DialogTitle>
            <DialogDescription>为该角色添加成员，可限定数据范围公司。</DialogDescription>
          </DialogHeader>
          <div className="space-y-4">
            <div className="grid gap-2 sm:grid-cols-[1fr_170px_auto]">
              <Select value={newMember.userId} onValueChange={(value) => setNewMember((prev) => ({ ...prev, userId: value }))}>
                <SelectTrigger className="w-full"><SelectValue placeholder="选择用户" /></SelectTrigger>
                <SelectContent>
                  {users.map((user) => (
                    <SelectItem key={user.id} value={user.id}>{user.name}{user.account ? ` · ${user.account}` : ''}</SelectItem>
                  ))}
                </SelectContent>
              </Select>
              <Select value={newMember.scopeCompanyId} onValueChange={(value) => setNewMember((prev) => ({ ...prev, scopeCompanyId: value }))}>
                <SelectTrigger className="w-full"><SelectValue /></SelectTrigger>
                <SelectContent>
                  <SelectItem value="all">全部公司</SelectItem>
                  {companies.map((company) => <SelectItem key={company.id} value={company.id}>{company.name}</SelectItem>)}
                </SelectContent>
              </Select>
              <Button onClick={() => void addMember()} disabled={saving}><UserPlus className="size-4" /> 添加</Button>
            </div>
            {membersLoading ? (
              <LoadingBlock />
            ) : members.length === 0 ? (
              <EmptyState title="暂无成员" description="从上方选择用户添加到该角色" />
            ) : (
              <Table>
                <TableHeader>
                  <TableRow>
                    <TableHead>成员</TableHead>
                    <TableHead>数据范围</TableHead>
                    <TableHead className="text-right">操作</TableHead>
                  </TableRow>
                </TableHeader>
                <TableBody>
                  {members.map((member) => {
                    const user = member.user ?? users.find((item) => item.id === (member.userId ?? member.user_id));
                    return (
                      <TableRow key={member.id}>
                        <TableCell>
                          <div className="font-medium">{member.userName ?? member.name ?? user?.name ?? '-'}</div>
                          <div className="text-xs text-muted-foreground">{member.userAccount ?? user?.account ?? user?.email ?? ''}</div>
                        </TableCell>
                        <TableCell>
                          {member.companyName ?? companies.find((company) => company.id === (member.scopeCompanyId ?? member.scope_company_id))?.name ?? '全部公司'}
                        </TableCell>
                        <TableCell className="text-right">
                          <Button variant="ghost" size="sm" className="text-destructive" onClick={() => void removeMember(member)}>
                            移除
                          </Button>
                        </TableCell>
                      </TableRow>
                    );
                  })}
                </TableBody>
              </Table>
            )}
          </div>
          <DialogFooter>
            <Button variant="outline" onClick={() => setMemberRole(null)}>关闭</Button>
          </DialogFooter>
        </DialogContent>
      </Dialog>
    </div>
  );
}
