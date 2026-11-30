import React, { useState, useEffect } from 'react';
import {
  Save,
  Send,
  Upload,
  X,
  Paperclip,
  RefreshCw,
  ArrowLeft,
} from 'lucide-react';
import { apiRequest } from '../lib/api';

function localToday() {
  const d = new Date();
  const y = d.getFullYear();
  const m = String(d.getMonth() + 1).padStart(2, '0');
  const day = String(d.getDate()).padStart(2, '0');
  return `${y}-${m}-${day}`;
}

export default function LedgerFormPage({
  user,
  categories,
  orgMembers,
  editingRecord = null,
  onSaved,
  onCancel,
  onToast,
}) {
  const isEdit = Boolean(editingRecord?.id);
  const activeCategories = categories.filter((c) => c.is_active !== false);

  const [form, setForm] = useState({
    ledger_no: editingRecord?.ledger_no || '',
    category_code: editingRecord?.category_code || activeCategories[0]?.code || 'EXPENSE',
    occur_date: editingRecord?.occur_date || localToday(),
    amount: editingRecord?.amount !== undefined ? String(editingRecord.amount) : '',
    handler_open_id: editingRecord?.handler_open_id || user.open_id,
    department: editingRecord?.department || user.department_name || '',
    project_name: editingRecord?.project_name || '',
    counterparty: editingRecord?.counterparty || '',
    remark: editingRecord?.remark || '',
    attachments: editingRecord?.attachments || [],
  });

  const [submitting, setSubmitting] = useState(false);
  const [uploading, setUploading] = useState(false);

  useEffect(() => {
    if (!isEdit && !form.ledger_no) {
      apiRequest('/ledgers/next-no')
        .then((res) => {
          setForm((prev) => ({ ...prev, ledger_no: res.data.ledger_no }));
        })
        .catch(() => {});
    }
  }, [isEdit]);

  const selectedCategory =
    categories.find((c) => c.code === form.category_code) || activeCategories[0];
  const requiredFields = selectedCategory?.field_permissions?.requiredFields || [];
  const hiddenFields = selectedCategory?.field_permissions?.hiddenFields || [];
  const readonlyForMember =
    user.role === 'member' ? selectedCategory?.field_permissions?.readonlyForMember || [] : [];

  const handleHandlerChange = (openId) => {
    const m = orgMembers.find((item) => item.open_id === openId);
    setForm((prev) => ({
      ...prev,
      handler_open_id: openId,
      department: m?.department_name || prev.department,
    }));
  };

  const regenerateNo = async () => {
    try {
      const res = await apiRequest('/ledgers/next-no');
      setForm((prev) => ({ ...prev, ledger_no: res.data.ledger_no }));
    } catch (err) {
      onToast(err.message, 'error');
    }
  };

  const handleFileUpload = async (e) => {
    const file = e.target.files?.[0];
    if (!file) return;
    setUploading(true);
    try {
      const fd = new FormData();
      fd.append('file', file);
      const res = await apiRequest('/attachments/upload', {
        method: 'POST',
        body: fd,
      });
      setForm((prev) => ({
        ...prev,
        attachments: [...prev.attachments, res.data],
      }));
      onToast(`附件「${res.data.name}」上传成功`, 'success');
    } catch (err) {
      onToast(err.message, 'error');
    } finally {
      setUploading(false);
      e.target.value = '';
    }
  };

  const removeAttachment = (idx) => {
    setForm((prev) => ({
      ...prev,
      attachments: prev.attachments.filter((_, i) => i !== idx),
    }));
  };

  const submitForm = async (submitImmediately = false) => {
    // 前端前置校验（后端同样有强校验）
    if (!form.ledger_no.trim()) {
      return onToast('台账编号不能为空', 'error');
    }
    if (!form.occur_date) {
      return onToast('发生日期不能为空', 'error');
    }
    if (form.occur_date > localToday()) {
      return onToast(`发生日期不能晚于当前日期（${localToday()}）`, 'error');
    }
    const amt = Number(form.amount);
    if (form.amount === '' || Number.isNaN(amt) || amt < 0) {
      return onToast('金额必须为大于等于 0 的有效数字', 'error');
    }

    setSubmitting(true);
    try {
      if (isEdit) {
        await apiRequest(`/ledgers/${editingRecord.id}`, {
          method: 'PUT',
          body: JSON.stringify({
            ...form,
            amount: amt,
          }),
        });
        if (submitImmediately) {
          const subRes = await apiRequest(`/ledgers/${editingRecord.id}/submit`, {
            method: 'POST',
            body: JSON.stringify({ comment: '修改后提交审批' }),
          });
          onToast(subRes.message, 'success');
          onSaved(subRes.data);
          return;
        }
        onToast('台账修改已保存', 'success');
        onSaved();
      } else {
        const res = await apiRequest('/ledgers', {
          method: 'POST',
          body: JSON.stringify({
            ...form,
            amount: amt,
            submit_immediately: submitImmediately,
          }),
        });
        onToast(res.message, 'success');
        onSaved(res.data);
      }
    } catch (err) {
      onToast(err.message, 'error');
    } finally {
      setSubmitting(false);
    }
  };

  return (
    <div className="max-w-4xl mx-auto">
      <div className="bg-white rounded-xl border border-[#DEE0E3] overflow-hidden">
        <div className="px-6 py-4 border-b border-[#DEE0E3] flex items-center justify-between bg-[#FAFBFC]">
          <div className="flex items-center gap-3">
            <button
              onClick={onCancel}
              className="p-1.5 rounded-lg hover:bg-[#EFF0F1] text-[#646A73]"
              title="返回"
            >
              <ArrowLeft className="w-4 h-4" />
            </button>
            <div>
              <h2 className="text-base font-semibold text-[#1F2329]">
                {isEdit ? `编辑台账 · ${editingRecord.ledger_no}` : '新增企业台账记录'}
              </h2>
              <p className="text-xs text-[#8F959E]">
                当前预设审批人：{selectedCategory?.approver_name || '系统管理员'}
              </p>
            </div>
          </div>
          <span className="text-xs px-2.5 py-1 rounded-full bg-[#E8F3FF] text-[#3370FF] font-medium">
            {isEdit ? '修改未审批单据' : '草稿录入 / 提审'}
          </span>
        </div>

        <div className="p-6 space-y-5">
          <div className="grid grid-cols-1 md:grid-cols-2 gap-4">
            {/* 台账编号 */}
            <div>
              <label className="block text-xs font-medium text-[#1F2329] mb-1.5">
                台账编号 <span className="text-[#F53F3F]">*</span>
                <span className="text-[#8F959E] font-normal ml-1">（全库唯一）</span>
              </label>
              <div className="flex gap-2">
                <input
                  type="text"
                  value={form.ledger_no}
                  disabled={readonlyForMember.includes('ledger_no')}
                  onChange={(e) => setForm({ ...form, ledger_no: e.target.value })}
                  placeholder="TZ-YYYYMM-0001"
                  className="w-full px-3 py-2 text-sm font-mono border border-[#DEE0E3] rounded-lg focus:outline-none focus:border-[#3370FF] disabled:bg-[#F5F6F7]"
                />
                {!isEdit && (
                  <button
                    type="button"
                    onClick={regenerateNo}
                    className="px-2.5 py-2 border border-[#DEE0E3] rounded-lg hover:bg-[#F5F6F7] text-[#646A73]"
                    title="重新生成编号"
                  >
                    <RefreshCw className="w-4 h-4" />
                  </button>
                )}
              </div>
            </div>

            {/* 台账类别 */}
            <div>
              <label className="block text-xs font-medium text-[#1F2329] mb-1.5">
                台账类别 <span className="text-[#F53F3F]">*</span>
              </label>
              <select
                value={form.category_code}
                onChange={(e) => setForm({ ...form, category_code: e.target.value })}
                className="w-full px-3 py-2 text-sm border border-[#DEE0E3] rounded-lg bg-white focus:outline-none focus:border-[#3370FF]"
              >
                {activeCategories.map((c) => (
                  <option key={c.code} value={c.code}>
                    {c.name}（审批：{c.approver_name || '管理员'}）
                  </option>
                ))}
              </select>
            </div>

            {/* 发生日期 */}
            <div>
              <label className="block text-xs font-medium text-[#1F2329] mb-1.5">
                发生日期 <span className="text-[#F53F3F]">*</span>
                <span className="text-[#8F959E] font-normal ml-1">（不得晚于今日）</span>
              </label>
              <input
                type="date"
                max={localToday()}
                value={form.occur_date}
                onChange={(e) => setForm({ ...form, occur_date: e.target.value })}
                className="w-full px-3 py-2 text-sm border border-[#DEE0E3] rounded-lg focus:outline-none focus:border-[#3370FF]"
              />
            </div>

            {/* 发生金额 */}
            <div>
              <label className="block text-xs font-medium text-[#1F2329] mb-1.5">
                金额（人民币元） <span className="text-[#F53F3F]">*</span>
              </label>
              <input
                type="number"
                step="0.01"
                min="0"
                value={form.amount}
                onChange={(e) => setForm({ ...form, amount: e.target.value })}
                placeholder="0.00"
                className="w-full px-3 py-2 text-sm border border-[#DEE0E3] rounded-lg focus:outline-none focus:border-[#3370FF]"
              />
            </div>

            {/* 经办人（来自飞书通讯录授权成员） */}
            <div>
              <label className="block text-xs font-medium text-[#1F2329] mb-1.5">
                经办人（飞书组织成员） <span className="text-[#F53F3F]">*</span>
              </label>
              <select
                value={form.handler_open_id}
                onChange={(e) => handleHandlerChange(e.target.value)}
                className="w-full px-3 py-2 text-sm border border-[#DEE0E3] rounded-lg bg-white focus:outline-none focus:border-[#3370FF]"
              >
                {orgMembers.map((m) => (
                  <option key={m.open_id} value={m.open_id}>
                    {m.name} — {m.department_name}
                  </option>
                ))}
              </select>
            </div>

            {/* 所属部门 */}
            <div>
              <label className="block text-xs font-medium text-[#1F2329] mb-1.5">
                所属部门 <span className="text-[#F53F3F]">*</span>
              </label>
              <input
                type="text"
                value={form.department}
                disabled={readonlyForMember.includes('department')}
                onChange={(e) => setForm({ ...form, department: e.target.value })}
                placeholder="自动带出经办人部门，可微调"
                className="w-full px-3 py-2 text-sm border border-[#DEE0E3] rounded-lg focus:outline-none focus:border-[#3370FF] disabled:bg-[#F5F6F7]"
              />
            </div>

            {/* 项目名称 */}
            {!hiddenFields.includes('project_name') && (
              <div>
                <label className="block text-xs font-medium text-[#1F2329] mb-1.5">
                  关联项目 {requiredFields.includes('project_name') && <span className="text-[#F53F3F]">*</span>}
                </label>
                <input
                  type="text"
                  value={form.project_name}
                  disabled={readonlyForMember.includes('project_name')}
                  onChange={(e) => setForm({ ...form, project_name: e.target.value })}
                  placeholder="请输入所属业务项目或专项名称"
                  className="w-full px-3 py-2 text-sm border border-[#DEE0E3] rounded-lg focus:outline-none focus:border-[#3370FF] disabled:bg-[#F5F6F7]"
                />
              </div>
            )}

            {/* 对方单位 */}
            {!hiddenFields.includes('counterparty') && (
              <div>
                <label className="block text-xs font-medium text-[#1F2329] mb-1.5">
                  对方单位 / 供应商 {requiredFields.includes('counterparty') && <span className="text-[#F53F3F]">*</span>}
                </label>
                <input
                  type="text"
                  value={form.counterparty}
                  disabled={readonlyForMember.includes('counterparty')}
                  onChange={(e) => setForm({ ...form, counterparty: e.target.value })}
                  placeholder="请输入收款方、客户或合作签约主体名称"
                  className="w-full px-3 py-2 text-sm border border-[#DEE0E3] rounded-lg focus:outline-none focus:border-[#3370FF] disabled:bg-[#F5F6F7]"
                />
              </div>
            )}
          </div>

          {/* 备注 */}
          {!hiddenFields.includes('remark') && (
            <div>
              <label className="block text-xs font-medium text-[#1F2329] mb-1.5">
                台账事由与备注 {requiredFields.includes('remark') && <span className="text-[#F53F3F]">*</span>}
              </label>
              <textarea
                rows={3}
                value={form.remark}
                onChange={(e) => setForm({ ...form, remark: e.target.value })}
                placeholder="请填写业务背景、合同条款摘要、发票号或费用明细说明..."
                className="w-full px-3 py-2 text-sm border border-[#DEE0E3] rounded-lg focus:outline-none focus:border-[#3370FF]"
              />
            </div>
          )}

          {/* 附件上传区 */}
          <div>
            <label className="block text-xs font-medium text-[#1F2329] mb-1.5">
              凭据与附件（发票、合同扫描件、验收单）
            </label>
            <div className="flex flex-wrap items-center gap-3">
              <label className="inline-flex items-center gap-1.5 px-3.5 py-2 rounded-lg border border-dashed border-[#3370FF] text-xs font-medium text-[#3370FF] bg-[#F8FAFF] hover:bg-[#E8F3FF] cursor-pointer transition">
                <Upload className="w-3.5 h-3.5" />
                {uploading ? '上传中...' : '上传附件文件'}
                <input type="file" className="hidden" onChange={handleFileUpload} disabled={uploading} />
              </label>
              <span className="text-xs text-[#8F959E]">支持 PDF、图片、Word、Excel，单文件 ≤ 15MB</span>
            </div>

            {form.attachments.length > 0 && (
              <div className="mt-3 space-y-1.5">
                {form.attachments.map((att, idx) => (
                  <div
                    key={`${att.url}-${idx}`}
                    className="flex items-center justify-between px-3 py-2 rounded-lg bg-[#F5F6F7] text-xs"
                  >
                    <a
                      href={att.url}
                      target="_blank"
                      rel="noreferrer"
                      className="inline-flex items-center gap-1.5 text-[#3370FF] hover:underline truncate"
                    >
                      <Paperclip className="w-3.5 h-3.5 shrink-0" />
                      <span>{att.name}</span>
                      <span className="text-[#8F959E]">({Math.max(1, Math.round((att.size || 0) / 1024))} KB)</span>
                    </a>
                    <button
                      type="button"
                      onClick={() => removeAttachment(idx)}
                      className="text-[#8F959E] hover:text-[#F53F3F] p-1"
                    >
                      <X className="w-3.5 h-3.5" />
                    </button>
                  </div>
                ))}
              </div>
            )}
          </div>
        </div>

        {/* 底部操作栏 */}
        <div className="px-6 py-4 bg-[#FAFBFC] border-t border-[#DEE0E3] flex flex-wrap items-center justify-end gap-3">
          <button
            type="button"
            onClick={onCancel}
            className="px-4 py-2 text-sm border border-[#DEE0E3] rounded-lg text-[#646A73] hover:bg-[#F2F3F5]"
          >
            取消
          </button>
          <button
            type="button"
            disabled={submitting}
            onClick={() => submitForm(false)}
            className="inline-flex items-center gap-1.5 px-4 py-2 text-sm border border-[#3370FF] text-[#3370FF] bg-white hover:bg-[#E8F3FF] rounded-lg font-medium disabled:opacity-50"
          >
            <Save className="w-4 h-4" />
            {isEdit ? '保存修改' : '保存草稿'}
          </button>
          <button
            type="button"
            disabled={submitting}
            onClick={() => submitForm(true)}
            className="inline-flex items-center gap-1.5 px-4 py-2 text-sm bg-[#3370FF] hover:bg-[#245BDB] text-white rounded-lg font-medium shadow-sm disabled:opacity-50"
          >
            <Send className="w-4 h-4" />
            保存并提交审批
          </button>
        </div>
      </div>
    </div>
  );
}
