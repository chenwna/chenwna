import React from 'react';
import {
  PlusCircle,
  Clock,
  Wallet,
  FolderKanban,
  ArrowUpRight,
  FileSpreadsheet,
  CheckCircle2,
  Eye,
} from 'lucide-react';
import StatusBadge from '../components/StatusBadge';
import { formatMoney, STATUS_META } from '../lib/api';

export default function DashboardPage({
  stats,
  loading,
  user,
  onNavigate,
  onOpenDetail,
  onQuickCreate,
}) {
  if (loading || !stats) {
    return (
      <div className="grid grid-cols-1 md:grid-cols-4 gap-4 animate-pulse">
        {[1, 2, 3, 4].map((i) => (
          <div key={i} className="h-28 bg-white rounded-xl border border-[#DEE0E3]" />
        ))}
      </div>
    );
  }

  const maxCatCount = Math.max(1, ...(stats.by_category || []).map((c) => c.count));

  const kpiCards = [
    {
      title: '今日新增台账',
      value: `${stats.today_created_count} 笔`,
      sub: `统计日期：${stats.today}`,
      icon: PlusCircle,
      iconBg: 'bg-[#E8F3FF] text-[#3370FF]',
      actionLabel: '新建台账',
      onClick: onQuickCreate,
    },
    {
      title: '待审批数量',
      value: `${stats.pending_approval_count} 笔`,
      sub: user.role === 'member' ? '本人待审单据' : '待处理审批流',
      icon: Clock,
      iconBg: 'bg-[#FFF7E8] text-[#FF7D00]',
      actionLabel: ['admin', 'approver'].includes(user.role) ? '去审批' : '查看列表',
      onClick: () => onNavigate(['admin', 'approver'].includes(user.role) ? 'approvals' : 'list', { status: 'pending_approval' }),
    },
    {
      title: '本月金额合计',
      value: formatMoney(stats.month_total_amount),
      sub: `已审批入账：${formatMoney(stats.approved_month_amount)}`,
      icon: Wallet,
      iconBg: 'bg-[#E8FFEA] text-[#00B42A]',
      actionLabel: '台账明细',
      onClick: () => onNavigate('list'),
    },
    {
      title: '可见台账总数',
      value: `${stats.total_count} 笔`,
      sub: `覆盖 ${(stats.by_category || []).length} 大标准台账类别`,
      icon: FolderKanban,
      iconBg: 'bg-[#F3E8FF] text-[#722ED1]',
      actionLabel: '筛选导出',
      onClick: () => onNavigate('list'),
    },
  ];

  return (
    <div className="space-y-5">
      {/* 顶部欢迎横幅 */}
      <div className="bg-white rounded-xl border border-[#DEE0E3] p-5 flex flex-col sm:flex-row sm:items-center sm:justify-between gap-4">
        <div>
          <h2 className="text-lg font-semibold text-[#1F2329]">
            你好，{user.name}
          </h2>
          <p className="text-sm text-[#646A73] mt-0.5">
            所属部门：{user.department_name} ｜ 数据范围：
            {user.role === 'admin'
              ? '企业全量台账数据'
              : user.role === 'approver'
              ? '审批流数据与本人经办台账'
              : '本人创建及经办台账'}
          </p>
        </div>
        <div className="flex items-center gap-2.5">
          <button
            onClick={() => onNavigate('list')}
            className="inline-flex items-center gap-1.5 px-3.5 py-2 rounded-lg border border-[#DEE0E3] bg-white hover:bg-[#F5F6F7] text-sm font-medium text-[#1F2329] transition"
          >
            <FileSpreadsheet className="w-4 h-4 text-[#3370FF]" />
            浏览与导出
          </button>
          <button
            onClick={onQuickCreate}
            className="inline-flex items-center gap-1.5 px-4 py-2 rounded-lg bg-[#3370FF] hover:bg-[#245BDB] text-sm font-medium text-white shadow-sm transition"
          >
            <PlusCircle className="w-4 h-4" />
            新增台账
          </button>
        </div>
      </div>

      {/* 核心四宫格指标卡 */}
      <div className="grid grid-cols-1 sm:grid-cols-2 xl:grid-cols-4 gap-4">
        {kpiCards.map((card) => {
          const Icon = card.icon;
          return (
            <div
              key={card.title}
              className="bg-white rounded-xl border border-[#DEE0E3] p-5 hover:shadow-sm transition flex flex-col justify-between"
            >
              <div className="flex items-start justify-between">
                <div>
                  <div className="text-xs font-medium text-[#646A73]">{card.title}</div>
                  <div className="text-2xl font-bold text-[#1F2329] mt-2 tracking-tight">
                    {card.value}
                  </div>
                </div>
                <div className={`w-10 h-10 rounded-lg flex items-center justify-center ${card.iconBg}`}>
                  <Icon className="w-5 h-5" />
                </div>
              </div>
              <div className="mt-4 pt-3 border-t border-[#F2F3F5] flex items-center justify-between text-xs">
                <span className="text-[#8F959E] truncate">{card.sub}</span>
                <button
                  onClick={card.onClick}
                  className="inline-flex items-center gap-0.5 text-[#3370FF] hover:underline font-medium shrink-0"
                >
                  {card.actionLabel}
                  <ArrowUpRight className="w-3.5 h-3.5" />
                </button>
              </div>
            </div>
          );
        })}
      </div>

      {/* 按类别统计与按状态分布 */}
      <div className="grid grid-cols-1 lg:grid-cols-3 gap-4">
        <div className="lg:col-span-2 bg-white rounded-xl border border-[#DEE0E3] p-5">
          <div className="flex items-center justify-between mb-4">
            <div>
              <h3 className="text-base font-semibold text-[#1F2329]">按台账类别统计数量与金额</h3>
              <p className="text-xs text-[#8F959E] mt-0.5">覆盖费用、资产、合同、采购、会议活动五大核心类别（点击可按类别筛选）</p>
            </div>
          </div>

          <div className="space-y-3.5">
            {(stats.by_category || []).map((cat) => {
              const widthPct = Math.max(6, Math.round((cat.count / maxCatCount) * 100));
              return (
                <div
                  key={cat.category_code}
                  onClick={() => onNavigate('list', { category_code: cat.category_code })}
                  className="group cursor-pointer p-3 rounded-lg border border-[#F2F3F5] hover:border-[#3370FF]/40 hover:bg-[#F8FAFF] transition"
                >
                  <div className="flex items-center justify-between text-sm mb-1.5">
                    <div className="font-medium text-[#1F2329] group-hover:text-[#3370FF] flex items-center gap-2">
                      <span>{cat.category_name}</span>
                      <span className="text-xs font-normal text-[#8F959E]">({cat.category_code})</span>
                    </div>
                    <div className="flex items-center gap-4 text-xs">
                      <span className="text-[#646A73]">
                        数量：<strong className="text-[#1F2329] text-sm">{cat.count}</strong> 条
                      </span>
                      <span className="text-[#646A73] w-32 text-right">
                        合计：<strong className="text-[#1F2329]">{formatMoney(cat.total_amount)}</strong>
                      </span>
                    </div>
                  </div>
                  <div className="w-full h-2 bg-[#F2F3F5] rounded-full overflow-hidden">
                    <div
                      className="h-full bg-[#3370FF] rounded-full transition-all duration-300"
                      style={{ width: `${cat.count === 0 ? 0 : widthPct}%` }}
                    />
                  </div>
                </div>
              );
            })}
          </div>
        </div>

        {/* 台账状态分布 */}
        <div className="bg-white rounded-xl border border-[#DEE0E3] p-5 flex flex-col justify-between">
          <div>
            <h3 className="text-base font-semibold text-[#1F2329]">台账生命周期状态分布</h3>
            <p className="text-xs text-[#8F959E] mt-0.5 mb-4">点击任一状态快速过滤对应单据</p>

            <div className="space-y-2.5">
              {Object.entries(STATUS_META).map(([key, meta]) => {
                const count = stats.by_status?.[key] || 0;
                return (
                  <button
                    key={key}
                    onClick={() => onNavigate('list', { status: key })}
                    className="w-full flex items-center justify-between px-3.5 py-2.5 rounded-lg border border-[#F2F3F5] hover:border-[#DEE0E3] hover:bg-[#F5F6F7] transition text-left"
                  >
                    <StatusBadge status={key} />
                    <span className="text-sm font-semibold text-[#1F2329]">{count} 条</span>
                  </button>
                );
              })}
            </div>
          </div>

          <div className="mt-4 pt-3 border-t border-[#F2F3F5] flex items-center gap-2 text-xs text-[#646A73]">
            <CheckCircle2 className="w-4 h-4 text-[#00B42A] shrink-0" />
            <span>审批结果自动通过飞书互动卡片实时推送至经办人</span>
          </div>
        </div>
      </div>

      {/* 最近更新台账列表 */}
      <div className="bg-white rounded-xl border border-[#DEE0E3] overflow-hidden">
        <div className="px-5 py-4 border-b border-[#DEE0E3] flex items-center justify-between">
          <h3 className="text-base font-semibold text-[#1F2329]">最近更新台账</h3>
          <button
            onClick={() => onNavigate('list')}
            className="text-xs font-medium text-[#3370FF] hover:underline"
          >
            查看全部台账 →
          </button>
        </div>
        <div className="overflow-x-auto">
          <table className="w-full text-sm text-left">
            <thead className="bg-[#F5F6F7] text-[#646A73] text-xs">
              <tr>
                <th className="px-4 py-3 font-medium">台账编号</th>
                <th className="px-4 py-3 font-medium">类别</th>
                <th className="px-4 py-3 font-medium">项目 / 事项</th>
                <th className="px-4 py-3 font-medium">经办人 / 部门</th>
                <th className="px-4 py-3 font-medium text-right">金额</th>
                <th className="px-4 py-3 font-medium">状态</th>
                <th className="px-4 py-3 font-medium text-right">操作</th>
              </tr>
            </thead>
            <tbody className="divide-y divide-[#F2F3F5]">
              {(stats.recent_records || []).length === 0 ? (
                <tr>
                  <td colSpan={7} className="px-4 py-8 text-center text-[#8F959E]">
                    暂无台账记录
                  </td>
                </tr>
              ) : (
                stats.recent_records.map((r) => (
                  <tr key={r.id} className="hover:bg-[#F8FAFF] transition">
                    <td className="px-4 py-3 font-mono text-xs font-medium text-[#3370FF]">
                      <button onClick={() => onOpenDetail(r.id)} className="hover:underline">
                        {r.ledger_no}
                      </button>
                    </td>
                    <td className="px-4 py-3">{r.category_name}</td>
                    <td className="px-4 py-3 max-w-[220px] truncate" title={r.project_name || r.remark}>
                      {r.project_name || r.remark || '-'}
                    </td>
                    <td className="px-4 py-3 text-xs text-[#646A73]">
                      <span className="text-[#1F2329] font-medium">{r.handler_name}</span> · {r.department}
                    </td>
                    <td className="px-4 py-3 text-right font-medium">{formatMoney(r.amount)}</td>
                    <td className="px-4 py-3">
                      <StatusBadge status={r.status} />
                    </td>
                    <td className="px-4 py-3 text-right">
                      <button
                        onClick={() => onOpenDetail(r.id)}
                        className="inline-flex items-center gap-1 text-xs text-[#3370FF] hover:underline"
                      >
                        <Eye className="w-3.5 h-3.5" />
                        详情
                      </button>
                    </td>
                  </tr>
                ))
              )}
            </tbody>
          </table>
        </div>
      </div>
    </div>
  );
}
