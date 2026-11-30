<template>
  <div class="page">
    <div class="page-head">
      <div>
        <h2 class="page-title">工作台</h2>
        <div class="page-sub">库存概览 · 本月出入库 · 临期预警 · 实时同步</div>
      </div>
      <div class="toolbar" style="margin: 0">
        <el-tag effect="plain" type="success">
          <span class="status-dot" :class="sync.online ? 'online' : 'offline'"></span>
          {{ sync.online ? '实时同步' : '离线' }} {{ sync.version }}
        </el-tag>
        <el-button :loading="loading" @click="loadAll">
          <el-icon><Refresh /></el-icon>&nbsp;刷新
        </el-button>
      </div>
    </div>

    <div class="stat-grid">
      <div class="stat-card">
        <div class="stat-label">在库货物数</div>
        <div class="stat-value">{{ summary.inStockGoodsCount || 0 }}</div>
        <div class="stat-note">库存数量大于 0 的货物</div>
      </div>
      <div class="stat-card">
        <div class="stat-label">库存总值</div>
        <div class="stat-value">¥ {{ money(summary.stockTotalValue) }}</div>
        <div class="stat-note">库存数量 × 单价</div>
      </div>
      <div class="stat-card">
        <div class="stat-label">临期批次</div>
        <div class="stat-value">{{ summary.expiringBatchCount || 0 }}</div>
        <div class="stat-note">剩余 {{ summary.expiringDays || 30 }} 天内到期</div>
      </div>
      <div class="stat-card">
        <div class="stat-label">待审核申请</div>
        <div class="stat-value">{{ summary.pendingCount || 0 }}</div>
        <div class="stat-note">
          <el-link type="primary" @click="$router.push('/outbound?status=PENDING')">前往审核</el-link>
        </div>
      </div>
      <div class="stat-card">
        <div class="stat-label">本月入库</div>
        <div class="stat-value">{{ summary.monthInboundCount || 0 }} <span style="font-size: 13px">单</span></div>
        <div class="stat-note">数量 {{ trimQty(summary.monthInboundQty) }} · ¥ {{ money(summary.monthInboundAmount) }}</div>
      </div>
      <div class="stat-card">
        <div class="stat-label">本月出库</div>
        <div class="stat-value">{{ summary.monthOutboundCount || 0 }} <span style="font-size: 13px">单</span></div>
        <div class="stat-note">数量 {{ trimQty(summary.monthOutboundQty) }} · ¥ {{ money(summary.monthOutboundAmount) }}</div>
      </div>
    </div>

    <div class="grid-2" style="margin-top: 16px">
      <div class="card">
        <div style="display: flex; justify-content: space-between; align-items: center; margin-bottom: 6px">
          <strong>近 14 天出入库趋势</strong>
          <span class="muted" style="font-size: 12px">按单据数统计</span>
        </div>
        <div ref="chartRef" class="chart"></div>
      </div>
      <div class="card">
        <div style="display: flex; justify-content: space-between; align-items: center; margin-bottom: 10px">
          <strong>临期 / 过期批次</strong>
          <el-link type="primary" @click="$router.push('/batches?expiringOnly=true')">查看全部</el-link>
        </div>
        <div v-if="!(summary.expiringBatches || []).length" class="empty">暂无临期批次</div>
        <div v-for="batch in summary.expiringBatches || []" :key="batch.id" class="expiring-row">
          <div>
            <div style="font-weight: 600; font-size: 13.5px">{{ batch.goodsName }}</div>
            <div class="muted" style="font-size: 12px">
              批次 {{ batch.batchNo }} · {{ batch.location }} · {{ batch.displayQty }}
            </div>
          </div>
          <el-tag :type="batch.status === 'EXPIRED' ? 'danger' : 'warning'" effect="light">
            {{ batch.status === 'EXPIRED' ? '已过期' : `剩 ${batch.daysLeft} 天` }}
          </el-tag>
        </div>
      </div>
    </div>

    <div class="card" style="margin-top: 16px">
      <div style="display: flex; justify-content: space-between; align-items: center; margin-bottom: 10px">
        <strong>最近库存流水</strong>
        <el-link type="primary" @click="$router.push('/flows')">查看全部</el-link>
      </div>
      <div class="table-wrap">
        <el-table :data="summary.recentFlows || []" size="small">
          <el-table-column prop="createdAt" label="时间" width="165" />
          <el-table-column prop="bizType" label="类型" width="90">
            <template #default="{ row }">{{ BIZ_TYPE[row.bizType] || row.bizType }}</template>
          </el-table-column>
          <el-table-column prop="goodsName" label="货物" min-width="140" show-overflow-tooltip />
          <el-table-column label="变化" width="110" align="right">
            <template #default="{ row }">
              <span :style="{ color: Number(row.changeQty) < 0 ? '#b91c1c' : '#15803d', fontWeight: 600 }">
                {{ Number(row.changeQty) > 0 ? '+' : '' }}{{ trimQty(row.changeQty) }}
              </span>
            </template>
          </el-table-column>
          <el-table-column label="结存" width="110" align="right">
            <template #default="{ row }">{{ trimQty(row.afterQty) }} {{ row.mainUnit }}</template>
          </el-table-column>
          <el-table-column prop="batchNo" label="批次" width="130" />
          <el-table-column prop="location" label="库位" width="90" />
          <el-table-column prop="operatorName" label="操作人" width="110" />
        </el-table>
      </div>
    </div>
  </div>
</template>

<script setup>
import { onBeforeUnmount, onMounted, reactive, ref, watch } from 'vue'
import * as echarts from 'echarts'
import { api } from '../api/http'
import { useSyncStore } from '../stores/sync'
import { BIZ_TYPE, money, trimQty } from '../utils/format'

const sync = useSyncStore()
const summary = reactive({})
const loading = ref(false)
const chartRef = ref()
let chart = null
let timer = null
let refreshing = false

function today() {
  return new Date()
}

function formatDate(d) {
  const y = d.getFullYear()
  const m = String(d.getMonth() + 1).padStart(2, '0')
  const day = String(d.getDate()).padStart(2, '0')
  return `${y}-${m}-${day}`
}

async function loadSummary() {
  try {
    const data = await api.get('/reports/summary', null, { skipBaseVersion: true })
    Object.keys(summary).forEach((key) => delete summary[key])
    Object.assign(summary, data)
  } catch (ignored) {
    // 错误已提示
  }
}

async function loadChart() {
  const end = today()
  const start = new Date()
  start.setDate(end.getDate() - 13)
  try {
    const [inbound, outbound] = await Promise.all([
      api.get('/reports/inbound', { start: formatDate(start), end: formatDate(end), dimension: 'day' }, { skipBaseVersion: true }),
      api.get('/reports/outbound', { start: formatDate(start), end: formatDate(end), dimension: 'day' }, { skipBaseVersion: true })
    ])
    renderChart(inbound.rows || [], outbound.rows || [])
  } catch (ignored) {
    // 错误已提示
  }
}

function renderChart(inboundRows, outboundRows) {
  if (!chartRef.value) return
  if (!chart) {
    chart = echarts.init(chartRef.value)
  }
  const periods = Array.from({ length: 14 }).map((_, index) => {
    const d = new Date()
    d.setDate(d.getDate() - 13 + index)
    return formatDate(d)
  })
  const inboundMap = Object.fromEntries(inboundRows.map((r) => [r.period, r.count]))
  const outboundMap = Object.fromEntries(outboundRows.map((r) => [r.period, r.count]))
  chart.setOption({
    color: ['#0f766e', '#f59e0b'],
    tooltip: { trigger: 'axis' },
    legend: { data: ['入库单数', '出库单数'], right: 0, top: 0 },
    grid: { left: 40, right: 16, top: 40, bottom: 28 },
    xAxis: {
      type: 'category',
      data: periods.map((p) => p.slice(5)),
      axisLine: { lineStyle: { color: '#e2e8f0' } },
      axisLabel: { color: '#64748b' }
    },
    yAxis: {
      type: 'value',
      minInterval: 1,
      splitLine: { lineStyle: { color: '#f1f5f9' } },
      axisLabel: { color: '#64748b' }
    },
    series: [
      {
        name: '入库单数',
        type: 'bar',
        barWidth: 10,
        itemStyle: { borderRadius: [4, 4, 0, 0] },
        data: periods.map((p) => inboundMap[p] || 0)
      },
      {
        name: '出库单数',
        type: 'line',
        smooth: true,
        symbolSize: 6,
        data: periods.map((p) => outboundMap[p] || 0)
      }
    ]
  })
}

async function loadAll() {
  if (refreshing) return
  refreshing = true
  loading.value = true
  try {
    await Promise.all([loadSummary(), loadChart()])
  } finally {
    loading.value = false
    refreshing = false
  }
}

function resize() {
  chart?.resize()
}

onMounted(() => {
  loadAll()
  timer = setInterval(loadSummary, 5000)
  window.addEventListener('resize', resize)
})

onBeforeUnmount(() => {
  if (timer) clearInterval(timer)
  window.removeEventListener('resize', resize)
  chart?.dispose()
  chart = null
})

watch(() => sync.revision, () => loadAll())
</script>

<style scoped>
.expiring-row {
  display: flex;
  align-items: center;
  justify-content: space-between;
  gap: 10px;
  padding: 10px 2px;
  border-bottom: 1px dashed var(--line);
}

.expiring-row:last-child {
  border-bottom: none;
}
</style>
