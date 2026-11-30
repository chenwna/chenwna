export function toNumber(value) {
  const n = Number(value)
  return Number.isFinite(n) ? n : 0
}

export function trimQty(value) {
  const n = toNumber(value)
  const fixed = n.toFixed(6)
  return fixed.replace(/\.?0+$/, '') || '0'
}

export function splitUnits(total, rate) {
  const q = toNumber(total)
  const r = Math.max(1, Number(rate) || 1)
  let main = Math.floor(q + 1e-9)
  let min = Math.round((q - main) * r)
  if (min >= r) {
    main += 1
    min = 0
  }
  return [main, min]
}

export function smartDisplay(total, mainUnit, minUnit, rate) {
  const r = Math.max(1, Number(rate) || 1)
  if (!minUnit || !String(minUnit).trim() || r <= 1) {
    return `${trimQty(total)} ${mainUnit || ''}`.trim()
  }
  const [main, min] = splitUnits(total, r)
  if (main === 0 && min === 0) return `0 ${mainUnit}`
  if (main === 0) return `${min} ${minUnit}`
  if (min === 0) return `${main} ${mainUnit}`
  return `${main} ${mainUnit} ${min} ${minUnit}`
}

export function money(value) {
  return toNumber(value).toLocaleString('zh-CN', {
    minimumFractionDigits: 2,
    maximumFractionDigits: 2
  })
}

export function moneyValue(value) {
  return Number(toNumber(value).toFixed(2))
}

export function percent(value) {
  return `${(toNumber(value) * 100).toFixed(1)}%`
}

export function formatDate(value) {
  if (!value) return '-'
  return String(value).slice(0, 10)
}

export function formatDateTime(value) {
  if (!value) return '-'
  return String(value).replace('T', ' ').slice(0, 19)
}

export const GOODS_STATUS = {
  IN_STOCK: { label: '在库', type: 'success' },
  DISABLED: { label: '停用', type: 'info' },
  SCRAPPED: { label: '报废', type: 'danger' }
}

export const REQUEST_STATUS = {
  DRAFT: { label: '草稿', type: 'info' },
  PENDING: { label: '待审核', type: 'warning' },
  REJECTED: { label: '已驳回', type: 'danger' },
  APPROVED: { label: '已批准', type: 'success' },
  CANCELLED: { label: '已取消', type: 'info' }
}

export const BATCH_STATUS = {
  NORMAL: { label: '正常', type: 'success' },
  EXPIRING: { label: '临期', type: 'warning' },
  EXPIRED: { label: '过期', type: 'danger' },
  SCRAPPED: { label: '已报废', type: 'info' },
  VOID: { label: '已作废', type: 'info' }
}

export const BIZ_TYPE = {
  INBOUND: '入库',
  OUTBOUND: '出库',
  TRANSFER: '调拨',
  STOCKTAKE: '盘点调整',
  SCRAP: '报废调整',
  ADJUST: '其他调整'
}

export const NOTIFICATION_TYPE = {
  OUTBOUND_SUBMITTED: '出库申请已提交',
  OUTBOUND_APPROVED: '出库审核通过',
  OUTBOUND_REJECTED: '出库审核驳回',
  STOCK_INSUFFICIENT: '库存不足提醒',
  BATCH_EXPIRING: '临期批次提醒',
  BATCH_EXPIRED: '过期批次提醒',
  STOCKTAKE_DIFF: '盘点差异提醒'
}

export function copyText(text) {
  if (navigator.clipboard) {
    navigator.clipboard.writeText(text)
  }
}
