import { useCallback, useEffect, useMemo, useState } from 'react';
import {
  Button,
  Checkbox,
  Input,
  InputNumber,
  Message,
  Modal,
  Select,
  Table,
  Tabs,
  Tag,
} from '@arco-design/web-react';
import {
  IconDelete,
  IconPlus,
  IconRefresh,
  IconSave,
} from '@arco-design/web-react/icon';
import { api } from '../api/client';
import UserSelect from '../components/UserSelect';
import { useApp } from '../context/AppContext';
import type {
  ApproverConfig,
  Category,
  FieldPermissionItem,
  Role,
  RoleBinding,
  UserOption,
} from '../types';

const ROLE_LABEL: Record<Role, string> = {
  admin: '管理员',
  approver: '审批人',
  member: '成员',
};

const FIELD_DEFS = [
  { key: 'ledger_no', label: '台账编号' },
  { key: 'category', label: '台账类别' },
  { key: 'occurred_date', label: '发生日期' },
  { key: 'amount', label: '金额' },
  { key: 'handler', label: '经办人' },
  { key: 'department', label: '部门' },
  { key: 'project', label: '项目' },
  { key: 'counterparty', label: '对方单位' },
  { key: 'remark', label: '备注' },
  { key: 'attachments', label: '附件' },
  { key: 'status', label: '状态' },
  { key: 'approval', label: '审批信息' },
  { key: 'audit', label: '审计信息' },
];

function CategoryPanel() {
  const [rows, setRows] = useState<Category[]>([]);
  const [loading, setLoading] = useState(false);
  const [visible, setVisible] = useState(false);
  const [editing, setEditing] = useState<Category | null>(null);
  const [form, setForm] = useState({
    code: '',
    name: '',
    prefix: '',
    sortOrder: 0,
    enabled: true,
  });

  const load = useCallback(async () => {
    setLoading(true);
    try {
      setRows(await api.adminCategories());
    } catch (err) {
      Message.error((err as Error).message);
    } finally {
      setLoading(false);
    }
  }, []);

  useEffect(() => {
    void load();
  }, [load]);

  const openCreate = () => {
    setEditing(null);
    setForm({ code: '', name: '', prefix: '', sortOrder: 0, enabled: true });
    setVisible(true);
  };

  const openEdit = (row: Category) => {
    setEditing(row);
    setForm({
      code: row.code,
      name: row.name,
      prefix: row.prefix,
      sortOrder: row.sortOrder,
      enabled: row.enabled,
    });
    setVisible(true);
  };

  const save = async () => {
    try {
      if (!form.code.trim() || !form.name.trim() || !form.prefix.trim()) {
        Message.warning('编码、名称、编号前缀不能为空');
        return;
      }
      if (editing) {
        await api.updateCategory(editing.id, {
          name: form.name,
          prefix: form.prefix,
          sortOrder: form.sortOrder,
          enabled: form.enabled,
        });
      } else {
        await api.createCategory(form);
      }
      Message.success('类别已保存');
      setVisible(false);
      await load();
    } catch (err) {
      Message.error((err as Error).message);
    }
  };

  return (
    <div className="stack">
      <div className="panel-toolbar">
        <div>
          <div className="card-title">台账类别</div>
          <div className="card-subtitle">新增、停用或调整编号前缀</div>
        </div>
        <Button type="primary" icon={<IconPlus />} onClick={openCreate}>
          新增类别
        </Button>
      </div>

      <Table
        rowKey="id"
        loading={loading}
        data={rows}
        pagination={false}
        columns={[
          { title: '编码', dataIndex: 'code', width: 120 },
          { title: '名称', dataIndex: 'name' },
          { title: '编号前缀', dataIndex: 'prefix', width: 100 },
          {
            title: '状态',
            dataIndex: 'enabled',
            width: 90,
            render: (value: boolean) =>
              value ? <Tag color="green">启用</Tag> : <Tag color="gray">停用</Tag>,
          },
          { title: '排序', dataIndex: 'sortOrder', width: 80 },
          {
            title: '操作',
            width: 100,
            render: (_: unknown, row: Category) => (
              <Button type="text" size="mini" onClick={() => openEdit(row)}>
                编辑
              </Button>
            ),
          },
        ]}
      />

      <Modal
        visible={visible}
        title={editing ? '编辑类别' : '新增类别'}
        onCancel={() => setVisible(false)}
        onOk={() => void save()}
        okText="保存"
        cancelText="取消"
        unmountOnExit
      >
        <div className="modal-form">
          <label>类别编码</label>
          <Input
            value={form.code}
            disabled={Boolean(editing)}
            placeholder="例如 expense"
            onChange={(value) => setForm({ ...form, code: value })}
          />
          <label>类别名称</label>
          <Input
            value={form.name}
            placeholder="例如 费用台账"
            onChange={(value) => setForm({ ...form, name: value })}
          />
          <label>编号前缀</label>
          <Input
            value={form.prefix}
            placeholder="例如 EXP"
            onChange={(value) => setForm({ ...form, prefix: value })}
          />
          <label>排序</label>
          <InputNumber
            value={form.sortOrder}
            onChange={(value) =>
              setForm({ ...form, sortOrder: Number(value) || 0 })
            }
          />
          <label>启用</label>
          <Checkbox
            checked={form.enabled}
            onChange={(checked) => setForm({ ...form, enabled: checked })}
          >
            允许在新增台账时选择
          </Checkbox>
        </div>
      </Modal>
    </div>
  );
}

function ApproverPanel() {
  const [rows, setRows] = useState<ApproverConfig[]>([]);
  const [categories, setCategories] = useState<Category[]>([]);
  const [loading, setLoading] = useState(false);
  const [visible, setVisible] = useState(false);
  const [newCategoryId, setNewCategoryId] = useState<string | undefined>();
  const [newApprover, setNewApprover] = useState<UserOption | null>(null);
  const [priority, setPriority] = useState(0);

  const load = useCallback(async () => {
    setLoading(true);
    try {
      const [approvers, cats] = await Promise.all([
        api.adminApprovers(),
        api.adminCategories(),
      ]);
      setRows(approvers);
      setCategories(cats);
    } catch (err) {
      Message.error((err as Error).message);
    } finally {
      setLoading(false);
    }
  }, []);

  useEffect(() => {
    void load();
  }, [load]);

  const add = () => {
    if (!newApprover) {
      Message.warning('请选择审批人');
      return;
    }
    setRows((prev) => [
      ...prev,
      {
        categoryId: newCategoryId || null,
        categoryName:
          categories.find((item) => item.id === newCategoryId)?.name ??
          '全局默认',
        approverOpenId: newApprover.openId,
        approverName: newApprover.name,
        priority,
        enabled: true,
      },
    ]);
    setVisible(false);
    setNewCategoryId(undefined);
    setNewApprover(null);
    setPriority(0);
  };

  const save = async () => {
    try {
      await api.saveApprovers(
        rows.map((row) => ({
          categoryId: row.categoryId ?? null,
          approverOpenId: row.approverOpenId,
          approverName: row.approverName,
          priority: row.priority ?? 0,
          enabled: row.enabled ?? true,
        })),
      );
      Message.success('审批人配置已保存');
      await load();
    } catch (err) {
      Message.error((err as Error).message);
    }
  };

  return (
    <div className="stack">
      <div className="panel-toolbar">
        <div>
          <div className="card-title">审批人配置</div>
          <div className="card-subtitle">
            按类别配置审批人；未配置类别的台账使用全局默认审批人
          </div>
        </div>
        <div className="panel-actions">
          <Button icon={<IconPlus />} onClick={() => setVisible(true)}>
            添加审批人
          </Button>
          <Button type="primary" icon={<IconSave />} onClick={() => void save()}>
            保存配置
          </Button>
        </div>
      </div>

      <Table
        rowKey={(row) =>
          `${row.categoryId ?? 'default'}-${row.approverOpenId}-${row.priority ?? 0}`
        }
        loading={loading}
        data={rows}
        pagination={false}
        columns={[
          {
            title: '适用范围',
            dataIndex: 'categoryName',
            render: (value: string, row: ApproverConfig) =>
              value || (row.categoryId ? '-' : '全局默认'),
          },
          { title: '审批人', dataIndex: 'approverName' },
          { title: '优先级', dataIndex: 'priority', width: 100 },
          {
            title: '状态',
            dataIndex: 'enabled',
            width: 90,
            render: (value: boolean) =>
              value === false ? <Tag color="gray">停用</Tag> : <Tag color="green">启用</Tag>,
          },
          {
            title: '操作',
            width: 90,
            render: (_: unknown, row: ApproverConfig) => (
              <Button
                type="text"
                size="mini"
                status="danger"
                icon={<IconDelete />}
                onClick={() =>
                  setRows((prev) =>
                    prev.filter(
                      (item) =>
                        !(
                          item.categoryId === row.categoryId &&
                          item.approverOpenId === row.approverOpenId &&
                          (item.priority ?? 0) === (row.priority ?? 0)
                        ),
                    ),
                  )
                }
              />
            ),
          },
        ]}
      />

      <Modal
        visible={visible}
        title="添加审批人"
        onCancel={() => setVisible(false)}
        onOk={add}
        okText="添加"
        cancelText="取消"
        unmountOnExit
      >
        <div className="modal-form">
          <label>适用范围</label>
          <Select
            allowClear
            placeholder="不选表示全局默认"
            value={newCategoryId}
            onChange={(value) => setNewCategoryId(value as string | undefined)}
            options={categories.map((item) => ({
              label: item.name,
              value: item.id,
            }))}
          />
          <label>审批人</label>
          <UserSelect
            onChange={(_openId, user) => setNewApprover(user ?? null)}
          />
          <label>优先级</label>
          <InputNumber
            value={priority}
            min={0}
            onChange={(value) => setPriority(Number(value) || 0)}
          />
        </div>
      </Modal>
    </div>
  );
}

function RolePanel() {
  const [rows, setRows] = useState<RoleBinding[]>([]);
  const [loading, setLoading] = useState(false);
  const [visible, setVisible] = useState(false);
  const [role, setRole] = useState<Role>('member');
  const [subjectType, setSubjectType] = useState<'user' | 'department'>('user');
  const [user, setUser] = useState<UserOption | null>(null);
  const [departmentId, setDepartmentId] = useState('');
  const [departmentName, setDepartmentName] = useState('');

  const load = useCallback(async () => {
    setLoading(true);
    try {
      setRows(await api.roleBindings());
    } catch (err) {
      Message.error((err as Error).message);
    } finally {
      setLoading(false);
    }
  }, []);

  useEffect(() => {
    void load();
  }, [load]);

  const add = async () => {
    const subjectId = subjectType === 'user' ? user?.openId : departmentId;
    const subjectName =
      subjectType === 'user' ? user?.name : departmentName || departmentId;
    if (!subjectId) {
      Message.warning('请选择用户或填写部门 ID');
      return;
    }
    try {
      await api.addRoleBinding({
        role,
        subjectType,
        subjectId,
        subjectName,
      });
      Message.success('角色绑定已添加');
      setVisible(false);
      setUser(null);
      setDepartmentId('');
      setDepartmentName('');
      await load();
    } catch (err) {
      Message.error((err as Error).message);
    }
  };

  const remove = (row: RoleBinding) => {
    Modal.confirm({
      title: '移除角色绑定',
      content: `确认移除「${row.subjectName || row.subjectId}」的${ROLE_LABEL[row.role]}角色？`,
      okText: '移除',
      cancelText: '取消',
      okButtonProps: { status: 'danger' },
      onOk: async () => {
        try {
          await api.deleteRoleBinding(row.id);
          Message.success('已移除');
          await load();
        } catch (err) {
          Message.error((err as Error).message);
          throw err;
        }
      },
    });
  };

  return (
    <div className="stack">
      <div className="panel-toolbar">
        <div>
          <div className="card-title">角色绑定</div>
          <div className="card-subtitle">
            管理员拥有全量权限；审批人可处理待审批；成员可管理本人台账
          </div>
        </div>
        <Button type="primary" icon={<IconPlus />} onClick={() => setVisible(true)}>
          添加绑定
        </Button>
      </div>

      <Table
        rowKey="id"
        loading={loading}
        data={rows}
        pagination={false}
        columns={[
          {
            title: '角色',
            dataIndex: 'role',
            width: 120,
            render: (value: Role) => (
              <Tag color={value === 'admin' ? 'arcoblue' : value === 'approver' ? 'orange' : 'gray'}>
                {ROLE_LABEL[value]}
              </Tag>
            ),
          },
          {
            title: '对象类型',
            dataIndex: 'subjectType',
            width: 110,
            render: (value: string) => (value === 'user' ? '用户' : '部门'),
          },
          { title: '对象名称', dataIndex: 'subjectName' },
          { title: '对象 ID', dataIndex: 'subjectId' },
          {
            title: '操作',
            width: 90,
            render: (_: unknown, row: RoleBinding) => (
              <Button
                type="text"
                size="mini"
                status="danger"
                icon={<IconDelete />}
                onClick={() => remove(row)}
              />
            ),
          },
        ]}
      />

      <Modal
        visible={visible}
        title="添加角色绑定"
        onCancel={() => setVisible(false)}
        onOk={() => void add()}
        okText="添加"
        cancelText="取消"
        unmountOnExit
      >
        <div className="modal-form">
          <label>角色</label>
          <Select
            value={role}
            onChange={(value) => setRole(value as Role)}
            options={[
              { label: '管理员', value: 'admin' },
              { label: '审批人', value: 'approver' },
              { label: '成员', value: 'member' },
            ]}
          />
          <label>对象类型</label>
          <Select
            value={subjectType}
            onChange={(value) => setSubjectType(value as 'user' | 'department')}
            options={[
              { label: '用户', value: 'user' },
              { label: '部门', value: 'department' },
            ]}
          />
          {subjectType === 'user' ? (
            <>
              <label>用户</label>
              <UserSelect onChange={(_openId, selected) => setUser(selected ?? null)} />
            </>
          ) : (
            <>
              <label>部门 ID</label>
              <Input
                value={departmentId}
                placeholder="例如 od_finance"
                onChange={setDepartmentId}
              />
              <label>部门名称</label>
              <Input
                value={departmentName}
                placeholder="例如 财务部"
                onChange={setDepartmentName}
              />
            </>
          )}
        </div>
      </Modal>
    </div>
  );
}

function FieldPanel() {
  const { refresh } = useApp();
  const [rows, setRows] = useState<FieldPermissionItem[]>([]);
  const [loading, setLoading] = useState(false);
  const [saving, setSaving] = useState(false);

  const load = useCallback(async () => {
    setLoading(true);
    try {
      setRows(await api.fieldPermissions());
    } catch (err) {
      Message.error((err as Error).message);
    } finally {
      setLoading(false);
    }
  }, []);

  useEffect(() => {
    void load();
  }, [load]);

  const get = (role: Role, fieldKey: string): FieldPermissionItem => {
    return (
      rows.find((row) => row.role === role && row.fieldKey === fieldKey) ?? {
        role,
        fieldKey,
        canView: false,
        canEdit: false,
      }
    );
  };

  const update = (
    role: Role,
    fieldKey: string,
    patch: Partial<FieldPermissionItem>,
  ) => {
    setRows((prev) => {
      const index = prev.findIndex(
        (row) => row.role === role && row.fieldKey === fieldKey,
      );
      if (index === -1) {
        return [
          ...prev,
          { role, fieldKey, canView: false, canEdit: false, ...patch },
        ];
      }
      const next = [...prev];
      next[index] = { ...next[index], ...patch };
      return next;
    });
  };

  const save = async () => {
    setSaving(true);
    try {
      const items: FieldPermissionItem[] = [];
      for (const role of ['admin', 'approver', 'member'] as Role[]) {
        for (const field of FIELD_DEFS) {
          items.push(get(role, field.key));
        }
      }
      setRows(await api.saveFieldPermissions(items));
      await refresh();
      Message.success('字段权限已保存');
    } catch (err) {
      Message.error((err as Error).message);
    } finally {
      setSaving(false);
    }
  };

  const columns = useMemo(
    () => [
      { title: '字段', dataIndex: 'label', width: 140 },
      ...(['admin', 'approver', 'member'] as Role[]).map((role) => ({
        title: ROLE_LABEL[role],
        width: 220,
        render: (_: unknown, field: { key: string }) => {
          const rule = get(role, field.key);
          return (
            <div className="field-rule">
              <Checkbox
                checked={rule.canView}
                onChange={(checked) =>
                  update(role, field.key, {
                    canView: checked,
                    canEdit: checked ? rule.canEdit : false,
                  })
                }
              >
                可见
              </Checkbox>
              <Checkbox
                checked={rule.canEdit}
                onChange={(checked) =>
                  update(role, field.key, {
                    canEdit: checked,
                    canView: checked ? true : rule.canView,
                  })
                }
              >
                可编辑
              </Checkbox>
            </div>
          );
        },
      })),
    ],
    [rows],
  );

  return (
    <div className="stack">
      <div className="panel-toolbar">
        <div>
          <div className="card-title">字段权限</div>
          <div className="card-subtitle">
            控制不同角色能看到、能编辑的台账字段；保存后立即生效
          </div>
        </div>
        <Button
          type="primary"
          icon={<IconSave />}
          loading={saving}
          onClick={() => void save()}
        >
          保存字段权限
        </Button>
      </div>

      <Table
        rowKey="key"
        loading={loading}
        data={FIELD_DEFS}
        columns={columns}
        pagination={false}
        scroll={{ x: 900 }}
      />
    </div>
  );
}

function UserPanel() {
  const [rows, setRows] = useState<UserOption[]>([]);
  const [loading, setLoading] = useState(false);
  const [syncing, setSyncing] = useState(false);

  const load = useCallback(async () => {
    setLoading(true);
    try {
      setRows(await api.adminUsers());
    } catch (err) {
      Message.error((err as Error).message);
    } finally {
      setLoading(false);
    }
  }, []);

  useEffect(() => {
    void load();
  }, [load]);

  const sync = async () => {
    setSyncing(true);
    try {
      const result = await api.syncUsers();
      Message.success(
        result.mode === 'feishu'
          ? `已同步 ${result.synced} 位飞书成员`
          : `当前为本地演示数据，共 ${result.synced} 位成员（配置飞书应用后将调用通讯录接口）`,
      );
      await load();
    } catch (err) {
      Message.error((err as Error).message);
    } finally {
      setSyncing(false);
    }
  };

  return (
    <div className="stack">
      <div className="panel-toolbar">
        <div>
          <div className="card-title">通讯录成员</div>
          <div className="card-subtitle">
            经办人与审批人只能从同步后的飞书用户中选择
          </div>
        </div>
        <Button icon={<IconRefresh />} loading={syncing} onClick={() => void sync()}>
          同步通讯录
        </Button>
      </div>

      <Table
        rowKey="openId"
        loading={loading}
        data={rows}
        pagination={false}
        columns={[
          { title: '姓名', dataIndex: 'name', width: 140 },
          { title: '邮箱', dataIndex: 'email' },
          { title: '部门', dataIndex: 'departmentName', width: 160 },
          { title: 'Open ID', dataIndex: 'openId' },
        ]}
      />
    </div>
  );
}

export default function Admin() {
  return (
    <div className="stack">
      <div className="page-heading">
        <div>
          <h1>系统管理</h1>
          <p>维护台账类别、审批人、角色、字段权限与通讯录成员。</p>
        </div>
      </div>

      <div className="card">
        <Tabs defaultActiveTab="categories">
          <Tabs.TabPane key="categories" title="台账类别">
            <CategoryPanel />
          </Tabs.TabPane>
          <Tabs.TabPane key="approvers" title="审批人">
            <ApproverPanel />
          </Tabs.TabPane>
          <Tabs.TabPane key="roles" title="角色绑定">
            <RolePanel />
          </Tabs.TabPane>
          <Tabs.TabPane key="fields" title="字段权限">
            <FieldPanel />
          </Tabs.TabPane>
          <Tabs.TabPane key="users" title="通讯录">
            <UserPanel />
          </Tabs.TabPane>
        </Tabs>
      </div>
    </div>
  );
}
