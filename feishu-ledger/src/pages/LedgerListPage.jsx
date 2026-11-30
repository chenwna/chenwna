import React, { useState, useEffect, useCallback } from 'react';
import {
  Search,
  RotateCcw,
  Download,
  Plus,
  Eye,
  Edit3,
  Send,
  Trash2,
  Ban,
  ArrowUpDown,
  ChevronLeft,
  ChevronRight,
} from 'lucide-react';
import StatusBadge from '../components/StatusBadge';
import { apiRequest, buildExportUrl, formatMoney, STATUS_META } from '../lib/api';

export default function LedgerListPage({
  user,
  categories,
  orgMembers,
  initialFilters = {},
  onOpenDetail,
  onEditRecord,
  onCreateNew,
  onToast,
  onDataChanged,
}) {
  const [filters, setFilters] = useState({
    ledger_no: initialFilters.ledger_no || '',
    category_code: initialFilters.category_code || '',
    status: initialFilters.status || '',
    handler: initialFilters.handler || '',
    department: initialFilters.department || '',
    date_from: initialFilters.date_from || '',
    date_to: initialFilters.date_to || '',
    amount_min: initialFilters.amount_min || '',
    amount_max: initialFilters.amount_max || '',
  });

  const [page, setPage] = useState(1);
  const [pageSize, setPageSize] = useState(20);
  const [sortBy, setSortBy] = useState('_created_at');
  const [sortOrder, setSortOrder] = useState('desc');
  const [result, setResult] = useState({ items: [], total: 0, sum_amount: 0, total_pages: 1 });
  const [loading, setLoading] = useState(false);

  useEffect(() => {
    setFilters((prev) => ({
      ...prev,
      category_code: initialFilters.category_code ?? '',
      status: initialFilters.status ?? '',
    }));
    setPage(1);
  }, [initialFilters.category_code, initialFilters.status]);

  const fetchList = useCallback(async () => {
    setLoading(true);
    try {
      const params = new URLSearchParams();
      Object.entries(filters).forEach(([k, v]) => {
        if (v !== '' && v !== null && v !== undefined) params.set(k, v);
      });
      params.set('page', String(page));
      params.set('page_size', String(pageSize));
      params.set('sort_by', sortBy);
      params.set('sort_order', sortOrder);

      const res = await apiRequest(`/ledgers?${params.toString()}`);
      setResult(res.data);
    } catch (err) {
      onToast(err.message, 'error');
    } finally {
      setLoading(false);
    }
  }, [filters, page, pageSize, sortBy, sortOrder, onToast]);

  useEffect(() => {
    fetchList();
  }, [fetchList]);

  const handleReset = () => {
    setFilters({
      ledger_no: '',
      category_code: '',
      status: '',
      handler: '',
      department: '',
      date_from: '',
      date_to: '',
      amount_min: '',
      amount_max: '',
    });
    setPage(1);
  };

  const toggleSort = (col) => {
    if (sortBy === col) {
      setSortOrder((prev) => (prev === 'desc' ? 'asc' : 'desc'));
    } else {
      setSortBy(col);
      setSortOrder('desc');
    }
  };

  const handleQuickSubmit = async (record) => {
    try {
      const res = await apiRequest(`/ledgers/${record.id}/submit`, {
        method: 'POST',
        body: JSON.stringify({ comment: '从列表页快捷提交审批' }),
      });
      onToast(res.message || '已提交审批', 'success');
      fetchList();
      onDataChanged?.();
    } catch (err) {
      onToast(err.message, 'error');
    }
  };

  const handleQuickVoid = async (record) => {
    if (!window.confirm(`确认将台账「${record.ledger_no}」标记为已作废吗？`)) return;
    try {
      const res = await apiRequest(`/ledgers/${record.id}/void`, {
        method: 'POST',
        body: JSON.stringify({ reason: '用户手动关闭作废' }),
      });
      onToast(res.message, 'success');
      fetchList();
      onDataChanged?.();
    } catch (err) {
      onToast(err.message, 'error');
    }
  };

  const handleDelete = async (record) => {
    if (!window.confirm(`确认永久删除已作废台账「${record.ledger_no}」吗？此操作不可撤销。`)) return;
    try {
      const res = await apiRequest(`/ledgers/${record.id}`, { method: 'DELETE' });
      onToast(res.message, 'success');
      fetchList();
      onDataChanged?.();
    } catch (err) {
      onToast(err.message, 'error');
    }
  };

  const handleExportExcel = () => {
    const url = buildExportUrl({
      ...filters,
      sort_by: sortBy,
      sort_order: sortOrder,
    });
    window.open(url, '_blank');
    onToast('正在按当前筛选条件导出 Excel 文件...', 'success');
  };

  const canEditRow = (r) => {
    if (!['draft', 'rejected'].includes(r.status)) return false;
    return user.role === 'admin' || r.creator_open_id === user.open_id || r.handler_open_id === user.open_id;
  };

  return (
    <div className="space-y-4">
      {/* 多维筛选面板 */}
      <div className="bg-white rounded-xl border border-[#DEE0E3] p-4 space-y-3">
        <div className="grid grid-cols-1 sm:grid-cols-2 lg:grid-cols-4 gap-3">
          <div>
            <label className="block text-xs text-[#646A73] mb-1">台账编号</label>
            <div className="relative">
              <Search className="w-4 h-4 text-[#8F959E] absolute left-3 top-2.5" />
              <input
                type="text"
                value={filters.ledger_no}
                onChange={(e) => {
                  setFilters({ ...filters, ledger_no: e.target.value });
                  setPage(1);
                }}
                placeholder="如 TZ-202611-0001"
                className="w-full pl-9 pr-3 py-1.5 text-sm border border-[#DEE0E3] rounded-lg focus:outline-none focus:border-[#3370FF]"
              />
            </div>
          </div>

          <div>
            <label className="block text-xs text-[#646A73] mb-1">台账类别</label>
            <select
              value={filters.category_code}
              onChange={(e) => {
                setFilters({ ...filters, category_code: e.target.value });
                setPage(1);
              }}
              className="w-full px-3 py-1.5 text-sm border border-[#DEE0E3] rounded-lg bg-white focus:outline-none focus:border-[#3370FF]"
            >
              <option value="">全部类别</option>
              {categories.map((c) => (
                <option key={c.code} value={c.code}>
                  {c.name}
                </option>
              ))}
            </select>
          </div>

          <div>
            <label className="block text-xs text-[#646A73] mb-1">台账状态</label>
            <select
              value={filters.status}
              onChange={(e) => {
                setFilters({ ...filters, status: e.target.value });
                setPage(1);
              }}
              className="w-full px-3 py-1.5 text-sm border border-[#DEE0E3] rounded-lg bg-white focus:outline-none focus:border-[#3370FF]"
            >
              <option value="">全部状态</option>
              {Object.entries(STATUS_META).map(([k, m]) => (
                <option key={k} value={k}>
                  {m.label}
                </option>
              ))}
            </select>
          </div>

          <div>
            <label className="block text-xs text-[#646A73] mb-1">经办人</label>
            <select
              value={filters.handler}
              onChange={(e) => {
                setFilters({ ...filters, handler: e.target.value });
                setPage(1);
              }}
              className="w-full px-3 py-1.5 text-sm border border-[#DEE0E3] rounded-lg bg-white focus:outline-none focus:border-[#3370FF]"
            >
              <option value="">全部经办人</option>
              {orgMembers.map((m) => (
                <option key={m.open_id} value={m.open_id}>
                  {m.name}（{m.department_name}）
                </option>
              ))}
            </select>
          </div>

          <div>
            <label className="block text-xs text-[#646A73] mb-1">所属部门</label>
            <input
              type="text"
              value={filters.department}
              onChange={(e) => {
                setFilters({ ...filters, department: e.target.value });
                setPage(1);
              }}
              placeholder="按部门名称筛选"
              className="w-full px-3 py-1.5 text-sm border border-[#DEE0E3] rounded-lg focus:outline-none focus:border-[#3370FF]"
            />
          </div>

          <div>
            <label className="block text-xs text-[#646A73] mb-1">发生日期区间</label>
            <div className="flex items-center gap-1.5">
              <input
                type="date"
                value={filters.date_from}
                onChange={(e) => {
                  setFilters({ ...filters, date_from: e.target.value });
                  setPage(1);
                }}
                className="w-full px-2 py-1.5 text-xs border border-[#DEE0E3] rounded-lg focus:outline-none focus:border-[#3370FF]"
              />
              <span className="text-[#8F959E] text-xs">至</span>
              <input
                type="date"
                value={filters.date_to}
                onChange={(e) => {
                  setFilters({ ...filters, date_to: e.target.value });
                  setPage(1);
                }}
                className="w-full px-2 py-1.5 text-xs border border-[#DEE0E3] rounded-lg focus:outline-none focus:border-[#3370FF]"
              />
            </div>
          </div>

          <div>
            <label className="block text-xs text-[#646A73] mb-1">金额区间（元）</label>
            <div className="flex items-center gap-1.5">
              <input
                type="number"
                min="0"
                value={filters.amount_min}
                onChange={(e) => {
                  setFilters({ ...filters, amount_min: e.target.value });
                  setPage(1);
                }}
                placeholder="最低"
                className="w-full px-2.5 py-1.5 text-sm border border-[#DEE0E3] rounded-lg focus:outline-none focus:border-[#3370FF]"
              />
              <span className="text-[#8F959E] text-xs">-</span>
              <input
                type="number"
                min="0"
                value={filters.amount_max}
                onChange={(e) => {
                  setFilters({ ...filters, amount_max: e.target.value });
                  setPage(1);
                }}
                placeholder="最高"
                className="w-full px-2.5 py-1.5 text-sm border border-[#DEE0E3] rounded-lg focus:outline-none focus:border-[#3370FF]"
              />
            </div>
          </div>

          <div className="flex items-end justify-between sm:justify-end gap-2">
            <button
              onClick={handleReset}
              className="inline-flex items-center gap-1.5 px-3 py-1.5 text-sm border border-[#DEE0E3] rounded-lg text-[#646A73] hover:bg-[#F5F6F7] transition"
            >
              <RotateCcw className="w-3.5 h-3.5" />
              重置
            </button>
            <button
              onClick={handleExportExcel}
              className="inline-flex items-center gap-1.5 px-3 py-1.5 text-sm border border-[#3370FF] text-[#3370FF] bg-[#E8F3FF]/40 hover:bg-[#E8F3FF] rounded-lg font-medium transition"
            >
              <Download className="w-3.5 h-3.5" />
              导出 Excel
            </button>
            <button
              onClick={onCreateNew}
              className="inline-flex items-center gap-1 px-3.5 py-1.5 text-sm bg-[#3370FF] hover:bg-[#245BDB] text-white rounded-lg font-medium transition"
            >
              <Plus className="w-4 h-4" />
              新增
            </button>
          </div>
        </div>
      </div>

      {/* 汇总状态条 */}
      <div className="flex flex-wrap items-center justify-between gap-2 text-xs text-[#646A73] px-1">
        <div>
          筛选结果共 <strong className="text-[#1F2329]">{result.total}</strong> 条记录，筛选金额合计：
          <strong className="text-[#3370FF] ml-1">{formatMoney(result.sum_amount)}</strong>
        </div>
        <div className="flex items-center gap-2">
          <span>每页条数：</span>
          <select
            value={pageSize}
            onChange={(e) => {
              setPageSize(Number(e.target.value));
              setPage(1);
            }}
            className="border border-[#DEE0E3] rounded px-2 py-0.5 bg-white text-[#1F2329]"
          >
            <option value={10}>10 条/页</option>
            <option value={20}>20 条/页（默认）</option>
            <option value={50}>50 条/页</option>
            <option value={100}>100 条/页（上限）</option>
          </select>
        </div>
      </div>

      {/* 数据表格 */}
      <div className="bg-white rounded-xl border border-[#DEE0E3] overflow-hidden">
        <div className="overflow-x-auto">
          <table className="w-full text-sm text-left">
            <thead className="bg-[#F5F6F7] text-[#646A73] text-xs border-b border-[#DEE0E3]">
              <tr>
                <th className="px-4 py-3 font-medium">
                  <button onClick={() => toggleSort('ledger_no')} className="inline-flex items-center gap-1 hover:text-[#1F2329]">
                    台账编号 <ArrowUpDown className="w-3 h-3" />
                  </button>
                </th>
                <th className="px-4 py-3 font-medium">台账类别</th>
                <th className="px-4 py-3 font-medium">
                  <button onClick={() => toggleSort('occur_date')} className="inline-flex items-center gap-1 hover:text-[#1F2329]">
                    发生日期 <ArrowUpDown className="w-3 h-3" />
                  </button>
                </th>
                <th className="px-4 py-3 font-medium text-right">
                  <button onClick={() => toggleSort('amount')} className="inline-flex items-center gap-1 hover:text-[#1F2329]">
                    金额 <ArrowUpDown className="w-3 h-3" />
                  </button>
                </th>
                <th className="px-4 py-3 font-medium">经办人 / 部门</th>
                <th className="px-4 py-3 font-medium">项目 / 对方单位</th>
                <th className="px-4 py-3 font-medium">状态</th>
                <th className="px-4 py-3 font-medium text-right">操作</th>
              </tr>
            </thead>
            <tbody className="divide-y divide-[#F2F3F5]">
              {loading ? (
                <tr>
                  <td colSpan={8} className="px-4 py-10 text-center text-[#8F959E]">
                    加载台账数据中...
                  </td>
                </tr>
              ) : result.items.length === 0 ? (
                <tr>
                  <td colSpan={8} className="px-4 py-12 text-center text-[#8F959E]">
                    未找到符合筛选条件的台账记录
                  </td>
                </tr>
              ) : (
                result.items.map((r) => (
                  <tr key={r.id} className="hover:bg-[#F8FAFF] transition">
                    <td className="px-4 py-3 font-mono text-xs font-medium text-[#3370FF] whitespace-nowrap">
                      <button onClick={() => onOpenDetail(r.id)} className="hover:underline">
                        {r.ledger_no}
                      </button>
                    </td>
                    <td className="px-4 py-3 whitespace-nowrap">{r.category_name}</td>
                    <td className="px-4 py-3 whitespace-nowrap text-xs text-[#646A73]">{r.occur_date}</td>
                    <td className="px-4 py-3 whitespace-nowrap text-right font-semibold text-[#1F2329]">
                      {formatMoney(r.amount)}
                    </td>
                    <td className="px-4 py-3 whitespace-nowrap">
                      <div className="text-sm text-[#1F2329] font-medium">{r.handler_name}</div>
                      <div className="text-xs text-[#8F959E]">{r.department}</div>
                    </td>
                    <td className="px-4 py-3 max-w-[220px]">
                      <div className="text-sm text-[#1F2329] truncate" title={r.project_name}>
                        {r.project_name || '-'}
                      </div>
                      <div className="text-xs text-[#8F959E] truncate" title={r.counterparty}>
                        {r.counterparty || '-'}
                      </div>
                    </td>
                    <td className="px-4 py-3 whitespace-nowrap">
                      <StatusBadge status={r.status} />
                    </td>
                    <td className="px-4 py-3 whitespace-nowrap text-right">
                      <div className="inline-flex items-center gap-2">
                        <button
                          onClick={() => onOpenDetail(r.id)}
                          className="inline-flex items-center gap-0.5 text-xs text-[#3370FF] hover:underline"
                          title="查看详情"
                        >
                          <Eye className="w-3.5 h-3.5" />
                          详情
                        </button>

                        {canEditRow(r) && (
                          <button
                            onClick={() => onEditRecord(r)}
                            className="inline-flex items-center gap-0.5 text-xs text-[#1F2329] hover:text-[#3370FF]"
                            title="编辑未审批台账"
                          >
                            <Edit3 className="w-3.5 h-3.5" />
                            编辑
                          </button>
                        )}

                        {canEditRow(r) && (
                          <button
                            onClick={() => handleQuickSubmit(r)}
                            className="inline-flex items-center gap-0.5 text-xs text-[#00B42A] hover:underline"
                            title="提交审批"
                          >
                            <Send className="w-3.5 h-3.5" />
                            提审
                          </button>
                        )}

                        {(user.role === 'admin' || r.creator_open_id === user.open_id) &&
                          ['draft', 'rejected'].includes(r.status) && (
                            <button
                              onClick={() => handleQuickVoid(r)}
                              className="inline-flex items-center gap-0.5 text-xs text-[#646A73] hover:text-[#FF7D00]"
                              title="作废"
                            >
                              <Ban className="w-3.5 h-3.5" />
                              作废
                            </button>
                          )}

                        {user.role === 'admin' && r.status === 'voided' && (
                          <button
                            onClick={() => handleDelete(r)}
                            className="inline-flex items-center gap-0.5 text-xs text-[#F53F3F] hover:underline"
                            title="仅管理员可删除已作废记录"
                          >
                            <Trash2 className="w-3.5 h-3.5" />
                            删除
                          </button>
                        )}
                      </div>
                    </td>
                  </tr>
                ))
              )}
            </tbody>
          </table>
        </div>

        {/* 分页器 */}
        <div className="px-4 py-3 border-t border-[#DEE0E3] flex items-center justify-between text-xs text-[#646A73]">
          <div>
            第 {result.page || 1} / {result.total_pages || 1} 页
          </div>
          <div className="flex items-center gap-2">
            <button
              disabled={page <= 1}
              onClick={() => setPage((p) => Math.max(1, p - 1))}
              className="inline-flex items-center gap-1 px-2.5 py-1 border border-[#DEE0E3] rounded disabled:opacity-40 hover:bg-[#F5F6F7]"
            >
              <ChevronLeft className="w-3.5 h-3.5" /> 上一页
            </button>
            <button
              disabled={page >= (result.total_pages || 1)}
              onClick={() => setPage((p) => p + 1)}
              className="inline-flex items-center gap-1 px-2.5 py-1 border border-[#DEE0E3] rounded disabled:opacity-40 hover:bg-[#F5F6F7]"
            >
              下一页 <ChevronRight className="w-3.5 h-3.5" />
            </button>
          </div>
        </div>
      </div>
    </div>
  );
}
