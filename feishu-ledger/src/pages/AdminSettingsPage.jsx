import React, { useState, useEffect, useCallback } from 'react';
import {
  Plus,
  Save,
  ShieldCheck,
  Users,
  Sliders,
} from 'lucide-react';
import { apiRequest, ROLE_META } from '../lib/api';

const CONFIGURABLE_FIELDS = [
  { key: 'project_name', label: '关联项目' },
  { key: 'counterparty', label: '对方单位' },
  { key: 'remark', label: '备注说明' },
];

export default function AdminSettingsPage({ onToast, onConfigChanged }) {
  const [categories, setCategories] = useState([]);
  const [members, setMembers] = useState([]);
  const [loading, setLoading] = useState(true);

  const [newCat, setNewCat] = useState({
    code: '',
    name: '',
    description: '',
    approver_open_id: '',
  });

  const [newMember, setNewMember] = useState({
    open_id: '',
    name: '',
    department_name: '',
    role: 'member',
  });

  const loadAdminData = useCallback(async () => {
    setLoading(true);
    try {
      const [catRes, memRes] = await Promise.all([
        apiRequest('/admin/categories'),
        apiRequest('/admin/members'),
      ]);
      setCategories(catRes.data || []);
      setMembers(memRes.data || []);
    } catch (err) {
      onToast(err.message, 'error');
    } finally {
      setLoading(false);
    }
  }, [onToast]);

  useEffect(() => {
    loadAdminData();
  }, [loadAdminData]);

  const approverCandidates = members.filter((m) => ['admin', 'approver'].includes(m.role));

  const toggleFieldRule = (cat, groupKey, fieldKey) => {
    const current = cat.field_permissions?.[groupKey] || [];
    const nextList = current.includes(fieldKey)
      ? current.filter((k) => k !== fieldKey)
      : [...current, fieldKey];

    setCategories((prev) =>
      prev.map((c) =>
        c.id === cat.id
          ? {
              ...c,
              field_permissions: {
                ...c.field_permissions,
                [groupKey]: nextList,
              },
            }
          : c
      )
    );
  };

  const handleSaveCategory = async (cat) => {
    try {
      const res = await apiRequest(`/admin/categories/${cat.id}`, {
        method: 'PUT',
        body: JSON.stringify({
          name: cat.name,
          description: cat.description,
          approver_open_id: cat.approver_open_id,
          is_active: cat.is_active,
          field_permissions: cat.field_permissions,
        }),
      });
      onToast(res.message, 'success');
      loadAdminData();
      onConfigChanged?.();
    } catch (err) {
      onToast(err.message, 'error');
    }
  };

  const handleAddCategory = async (e) => {
    e.preventDefault();
    if (!newCat.code.trim() || !newCat.name.trim()) {
      return onToast('请填写类别编码与名称', 'error');
    }
    try {
      const res = await apiRequest('/admin/categories', {
        method: 'POST',
        body: JSON.stringify(newCat),
      });
      onToast(res.message, 'success');
      setNewCat({ code: '', name: '', description: '', approver_open_id: '' });
      loadAdminData();
      onConfigChanged?.();
    } catch (err) {
      onToast(err.message, 'error');
    }
  };

  const handleUpdateMemberRole = async (member, nextRole) => {
    try {
      const res = await apiRequest('/admin/members', {
        method: 'POST',
        body: JSON.stringify({
          open_id: member.open_id,
          name: member.name,
          department_name: member.department_name,
          email: member.email,
          role: nextRole,
        }),
      });
      onToast(res.message, 'success');
      loadAdminData();
      onConfigChanged?.();
    } catch (err) {
      onToast(err.message, 'error');
    }
  };

  const handleAddMember = async (e) => {
    e.preventDefault();
    if (!newMember.open_id.trim() || !newMember.name.trim()) {
      return onToast('请填写飞书 OpenID 与成员姓名', 'error');
    }
    try {
      const res = await apiRequest('/admin/members', {
        method: 'POST',
        body: JSON.stringify(newMember),
      });
      onToast(res.message, 'success');
      setNewMember({ open_id: '', name: '', department_name: '', role: 'member' });
      loadAdminData();
      onConfigChanged?.();
    } catch (err) {
      onToast(err.message, 'error');
    }
  };

  if (loading) {
    return (
      <div className="bg-white rounded-xl border border-[#DEE0E3] p-10 text-center text-[#8F959E]">
        加载系统配置中...
      </div>
    );
  }

  return (
    <div className="space-y-6">
      {/* 模块一：台账类别、责任审批人、动态字段权限配置 */}
      <div className="bg-white rounded-xl border border-[#DEE0E3] p-5 space-y-4">
        <div className="flex items-center gap-2 border-b border-[#F2F3F5] pb-3">
          <Sliders className="w-4 h-4 text-[#3370FF]" />
          <div>
            <h2 className="text-base font-semibold text-[#1F2329]">台账类别、审批人与字段权限配置</h2>
            <p className="text-xs text-[#8F959E]">
              可按类别指定责任审批人，并精细化控制字段必填、隐藏或对普通成员只读
            </p>
          </div>
        </div>

        <div className="space-y-4">
          {categories.map((cat) => (
            <div key={cat.id} className="p-4 rounded-xl border border-[#DEE0E3] bg-[#FAFBFC] space-y-3">
              <div className="grid grid-cols-1 md:grid-cols-4 gap-3 items-center">
                <div>
                  <label className="block text-[11px] text-[#8F959E]">类别名称 ({cat.code})</label>
                  <input
                    type="text"
                    value={cat.name}
                    onChange={(e) =>
                      setCategories((prev) =>
                        prev.map((c) => (c.id === cat.id ? { ...c, name: e.target.value } : c))
                      )
                    }
                    className="mt-1 w-full px-2.5 py-1.5 text-sm bg-white border border-[#DEE0E3] rounded-lg"
                  />
                </div>

                <div>
                  <label className="block text-[11px] text-[#8F959E]">绑定责任审批人</label>
                  <select
                    value={cat.approver_open_id}
                    onChange={(e) =>
                      setCategories((prev) =>
                        prev.map((c) => (c.id === cat.id ? { ...c, approver_open_id: e.target.value } : c))
                      )
                    }
                    className="mt-1 w-full px-2.5 py-1.5 text-sm bg-white border border-[#DEE0E3] rounded-lg"
                  >
                    <option value="">默认（任意审批人）</option>
                    {approverCandidates.map((m) => (
                      <option key={m.open_id} value={m.open_id}>
                        {m.name}（{ROLE_META[m.role]?.label}）
                      </option>
                    ))}
                  </select>
                </div>

                <div>
                  <label className="block text-[11px] text-[#8F959E]">类别说明</label>
                  <input
                    type="text"
                    value={cat.description}
                    onChange={(e) =>
                      setCategories((prev) =>
                        prev.map((c) => (c.id === cat.id ? { ...c, description: e.target.value } : c))
                      )
                    }
                    className="mt-1 w-full px-2.5 py-1.5 text-sm bg-white border border-[#DEE0E3] rounded-lg"
                  />
                </div>

                <div className="flex items-end justify-between md:justify-end gap-3 pt-3 md:pt-0">
                  <label className="inline-flex items-center gap-1.5 text-xs text-[#1F2329] cursor-pointer">
                    <input
                      type="checkbox"
                      checked={cat.is_active}
                      onChange={(e) =>
                        setCategories((prev) =>
                          prev.map((c) => (c.id === cat.id ? { ...c, is_active: e.target.checked } : c))
                        )
                      }
                    />
                    启用类别
                  </label>
                  <button
                    onClick={() => handleSaveCategory(cat)}
                    className="inline-flex items-center gap-1 px-3 py-1.5 rounded-lg bg-[#3370FF] hover:bg-[#245BDB] text-white text-xs font-medium"
                  >
                    <Save className="w-3.5 h-3.5" />
                    保存配置
                  </button>
                </div>
              </div>

              {/* 字段级权限矩阵 */}
              <div className="pt-2 border-t border-[#ECEEF0] flex flex-wrap items-center gap-6 text-xs">
                <div className="flex items-center gap-2">
                  <span className="text-[#646A73] font-medium">必填字段：</span>
                  {CONFIGURABLE_FIELDS.map((f) => (
                    <label key={f.key} className="inline-flex items-center gap-1 cursor-pointer">
                      <input
                        type="checkbox"
                        checked={(cat.field_permissions?.requiredFields || []).includes(f.key)}
                        onChange={() => toggleFieldRule(cat, 'requiredFields', f.key)}
                      />
                      <span>{f.label}</span>
                    </label>
                  ))}
                </div>

                <div className="flex items-center gap-2">
                  <span className="text-[#646A73] font-medium">隐藏字段：</span>
                  {CONFIGURABLE_FIELDS.map((f) => (
                    <label key={f.key} className="inline-flex items-center gap-1 cursor-pointer">
                      <input
                        type="checkbox"
                        checked={(cat.field_permissions?.hiddenFields || []).includes(f.key)}
                        onChange={() => toggleFieldRule(cat, 'hiddenFields', f.key)}
                      />
                      <span>{f.label}</span>
                    </label>
                  ))}
                </div>

                <div className="flex items-center gap-2">
                  <span className="text-[#646A73] font-medium">普通成员只读：</span>
                  {CONFIGURABLE_FIELDS.map((f) => (
                    <label key={f.key} className="inline-flex items-center gap-1 cursor-pointer">
                      <input
                        type="checkbox"
                        checked={(cat.field_permissions?.readonlyForMember || []).includes(f.key)}
                        onChange={() => toggleFieldRule(cat, 'readonlyForMember', f.key)}
                      />
                      <span>{f.label}</span>
                    </label>
                  ))}
                </div>
              </div>
            </div>
          ))}
        </div>

        {/* 新增自定义台账类别 */}
        <form onSubmit={handleAddCategory} className="pt-3 border-t border-[#DEE0E3] grid grid-cols-1 sm:grid-cols-5 gap-2.5">
          <input
            type="text"
            value={newCat.code}
            onChange={(e) => setNewCat({ ...newCat, code: e.target.value })}
            placeholder="新类别编码 (如 MARKETING)"
            className="px-3 py-1.5 text-sm border border-[#DEE0E3] rounded-lg"
          />
          <input
            type="text"
            value={newCat.name}
            onChange={(e) => setNewCat({ ...newCat, name: e.target.value })}
            placeholder="新类别中文名称"
            className="px-3 py-1.5 text-sm border border-[#DEE0E3] rounded-lg"
          />
          <input
            type="text"
            value={newCat.description}
            onChange={(e) => setNewCat({ ...newCat, description: e.target.value })}
            placeholder="用途说明"
            className="px-3 py-1.5 text-sm border border-[#DEE0E3] rounded-lg"
          />
          <select
            value={newCat.approver_open_id}
            onChange={(e) => setNewCat({ ...newCat, approver_open_id: e.target.value })}
            className="px-3 py-1.5 text-sm border border-[#DEE0E3] rounded-lg bg-white"
          >
            <option value="">选择责任审批人</option>
            {approverCandidates.map((m) => (
              <option key={m.open_id} value={m.open_id}>
                {m.name}
              </option>
            ))}
          </select>
          <button
            type="submit"
            className="inline-flex items-center justify-center gap-1 px-4 py-1.5 bg-[#3370FF] hover:bg-[#245BDB] text-white text-sm rounded-lg font-medium"
          >
            <Plus className="w-4 h-4" />
            添加类别
          </button>
        </form>
      </div>

      {/* 模块二：飞书组织成员与 RBAC 角色授权 */}
      <div className="bg-white rounded-xl border border-[#DEE0E3] p-5 space-y-4">
        <div className="flex items-center gap-2 border-b border-[#F2F3F5] pb-3">
          <Users className="w-4 h-4 text-[#3370FF]" />
          <div>
            <h2 className="text-base font-semibold text-[#1F2329]">飞书成员与角色权限分配（RBAC）</h2>
            <p className="text-xs text-[#8F959E]">
              管理员拥有全局配置与删除作废单据权限；审批人负责审核流；普通成员仅能访问本人相关台账；未授权用户禁止访问任何数据
            </p>
          </div>
        </div>

        <div className="overflow-x-auto">
          <table className="w-full text-sm text-left">
            <thead className="bg-[#F5F6F7] text-[#646A73] text-xs">
              <tr>
                <th className="px-4 py-2.5 font-medium">飞书成员姓名</th>
                <th className="px-4 py-2.5 font-medium">飞书 OpenID</th>
                <th className="px-4 py-2.5 font-medium">所属部门</th>
                <th className="px-4 py-2.5 font-medium">当前角色</th>
                <th className="px-4 py-2.5 font-medium text-right">角色调整</th>
              </tr>
            </thead>
            <tbody className="divide-y divide-[#F2F3F5]">
              {members.map((m) => (
                <tr key={m.id}>
                  <td className="px-4 py-2.5 font-medium text-[#1F2329]">{m.name}</td>
                  <td className="px-4 py-2.5 font-mono text-xs text-[#646A73]">{m.open_id}</td>
                  <td className="px-4 py-2.5 text-xs text-[#646A73]">{m.department_name}</td>
                  <td className="px-4 py-2.5">
                    <span className={`inline-block text-xs px-2 py-0.5 rounded border ${ROLE_META[m.role]?.badge || ''}`}>
                      {ROLE_META[m.role]?.label || m.role}
                    </span>
                  </td>
                  <td className="px-4 py-2.5 text-right">
                    <select
                      value={m.role}
                      onChange={(e) => handleUpdateMemberRole(m, e.target.value)}
                      className="text-xs border border-[#DEE0E3] rounded px-2 py-1 bg-white"
                    >
                      <option value="admin">管理员 (admin)</option>
                      <option value="approver">审批人 (approver)</option>
                      <option value="member">普通成员 (member)</option>
                      <option value="unauthorized">未授权禁用 (unauthorized)</option>
                    </select>
                  </td>
                </tr>
              ))}
            </tbody>
          </table>
        </div>

        <form onSubmit={handleAddMember} className="pt-3 border-t border-[#DEE0E3] grid grid-cols-1 sm:grid-cols-5 gap-2.5">
          <input
            type="text"
            value={newMember.open_id}
            onChange={(e) => setNewMember({ ...newMember, open_id: e.target.value })}
            placeholder="飞书 OpenID (ou_xxx)"
            className="px-3 py-1.5 text-sm border border-[#DEE0E3] rounded-lg font-mono"
          />
          <input
            type="text"
            value={newMember.name}
            onChange={(e) => setNewMember({ ...newMember, name: e.target.value })}
            placeholder="员工姓名"
            className="px-3 py-1.5 text-sm border border-[#DEE0E3] rounded-lg"
          />
          <input
            type="text"
            value={newMember.department_name}
            onChange={(e) => setNewMember({ ...newMember, department_name: e.target.value })}
            placeholder="飞书部门名称"
            className="px-3 py-1.5 text-sm border border-[#DEE0E3] rounded-lg"
          />
          <select
            value={newMember.role}
            onChange={(e) => setNewMember({ ...newMember, role: e.target.value })}
            className="px-3 py-1.5 text-sm border border-[#DEE0E3] rounded-lg bg-white"
          >
            <option value="member">普通成员</option>
            <option value="approver">审批人</option>
            <option value="admin">管理员</option>
          </select>
          <button
            type="submit"
            className="inline-flex items-center justify-center gap-1 px-4 py-1.5 bg-[#3370FF] hover:bg-[#245BDB] text-white text-sm rounded-lg font-medium"
          >
            <ShieldCheck className="w-4 h-4" />
            添加授权成员
          </button>
        </form>
      </div>
    </div>
  );
}
