<template>
  <div class="page">
    <div class="page-head">
      <div>
        <h2 class="page-title">报表中心</h2>
        <div class="page-sub">时间 / 部门 / 货物 / 库位 / 供应商维度 · 图表与 Excel 导出</div>
      </div>
      <el-button type="primary" plain :loading="loading" @click="exportExcel">
        <el-icon><Download /></el-icon>&nbsp;导出 Excel
      </el-button>
    </div>

    <div class="card">
      <el-tabs v-model="tab" @tab-change="onTabChange">
        <el-tab-pane label="入库统计" name="inbound" />
        <el-tab-pane label="出库统计" name="outbound" />
        <el-tab-pane label="调拨统计" name="transfer" />
        <el-tab-pane label="盘点差异" name="stocktake" />
        <el-tab-pane label="库存价值" name="stockValue" />
        <el-tab-pane label="部门领用" name="departmentUsage" />
        <el-tab-pane label="货物周转" name="turnover" />
      </el-tabs>

      <div class="toolbar">
        <template v-if="!['stockValue'].includes(tab)">
          <el-date-picker v-model="range" type="daterange" value-format="YYYY-MM-DD"
                          start-placeholder="开始日期" end-placeholder="结束日期" style="width: 250px"
                          @change="load" />
          <el-select v-if="!['departmentUsage', 'turnover'].includes(tab)" v-model="dimension"
                     style="width: 120px" @change="load">
            <el-option label="按日" value="day" />
            <el-option label="按月" value="month" />
            <el-option label="按年" value="year" />
          </el-select>
          <el-select v-if="['inbound', 'outbound'].includes(tab)" v-model="departmentId" placeholder="全部部门"
                     clearable style="width: 150px" @change="load">
            <el-option v-for="d in departments" :key="d.id" :label="d.name" :value="d.id" />
          </el-select>
          <el-select v-if="['inbound', 'outbound', 'transfer', 'stocktake'].includes(tab)" v-model="goodsId"
                     placeholder="全部货物" clearable filterable style="width: 200px" @change="load">
            <el-option v-for="g in goodsOptions" :key="g.id" :label="`${g.sku} · ${g.name}`" :value="g.id" />
          </el-select>
        </template>
        <el-select v-if="tab === 'stockValue'" v-model="groupBy" style="width: 140px" @change="load">
          <el-option label="按部门" value="department" />
          <el-option label="按货物" value="goods" />
        </el-select>
        <div class="spacer"></div>
        <span class="muted" style="font-size: 12px">默认最近 30 天，最长 5 年</span>
      </div>

      <div ref="chartRef" class="chart" v-show="hasChart"></div>

      <div class="table-wrap" style="margin-top: 10px">
        <el-table v-if="['inbound', 'outbound', 'transfer', 'stocktake'].includes(tab)"
                  :data="data.rows || []" v-loading="loading" size="small">
          <el-table-column prop="period" label="时间" />
          <el-table-column prop="count" label="单据数" width="110" />
          <el-table-column label="数量" width="140" align="right">
            <template #default="{ row }">{{ trimQty(row.qty) }}</template>
          </el-table-column>
          <el-table-column label="金额" width="140" align="right">
            <template #default="{ row }">¥ {{ money(row.amount) }}</template>
          </el-table-column>
        </el-table>

        <el-table v-if="tab === 'stockValue'" :data="valueRows" v-loading="loading" size="small">
          <el-table-column prop="name" :label="groupBy === 'department' ? '部门' : '货物'" />
          <el-table-column label="库存数量（主单位）" width="180" align="right">
            <template #default="{ row }">{{ trimQty(row.qty) }}</template>
          </el-table-column>
          <el-table-column label="库存金额" width="160" align="right">
            <template #default="{ row }">¥ {{ money(row.amount) }}</template>
          </el-table-column>
        </el-table>

        <el-table v-if="tab === 'departmentUsage'" :data="usageRows" v-loading="loading" size="small">
          <el-table-column prop="departmentName" label="部门" />
          <el-table-column prop="count" label="领用单数" width="120" />
          <el-table-column label="领用数量" width="160" align="right">
            <template #default="{ row }">{{ trimQty(row.qty) }}</template>
          </el-table-column>
          <el-table-column label="领用金额" width="160" align="right">
            <template #default="{ row }">¥ {{ money(row.amount) }}</template>
          </el-table-column>
        </el-table>

        <el-table v-if="tab === 'turnover'" :data="turnoverRows" v-loading="loading" size="small">
          <el-table-column prop="goodsName" label="货物" />
          <el-table-column label="期间出库量" width="150" align="right">
            <template #default="{ row }">{{ trimQty(row.outboundQty) }}</template>
          </el-table-column>
          <el-table-column label="期末库存" width="150" align="right">
            <template #default="{ row }">{{ trimQty(row.avgStock) }}</template>
          </el-table-column>
          <el-table-column label="周转率" width="120" align="right">
            <template #default="{ row }">{{ Number(row.turnover).toFixed(2) }}</template>
          </el-table-column>
        </el-table>
      </div>

      <div v-if="['inbound', 'outbound', 'transfer', 'stocktake'].includes(tab)" class="totals">
        <span>合计单据：<strong>{{ trimQty(data.totals?.count) }}</strong></span>
        <span>合计数量：<strong>{{ trimQty(data.totals?.qty) }}</strong></span>
        <span>合计金额：<strong>¥ {{ money(data.totals?.amount) }}</strong></span>
      </div>
    </div>
  </div>
</template>

<script setup>
import { computed, nextTick, onBeforeUnmount, onMounted, ref } from 'vue'
import * as echarts from 'echarts'
import { api } from '../api/http'
import { money, trimQty } from '../utils/format'

const tab = ref('inbound')
const loading = ref(false)
const chartRef = ref()
const range = ref([])
const dimension = ref('day')
const departmentId = ref(null)
const goodsId = ref(null)
const groupBy = ref('department')
const data = ref({ rows: [], totals: {} })
const valueRows = ref([])
const usageRows = ref([])
const turnoverRows = ref([])
const departments = ref([])
const goodsOptions = ref([])
let chart = null

const hasChart = computed(() => true)

function defaultRange() {
  const end = new Date()
  const start = new Date()
  start.setDate(end.getDate() - 29)
  const fmt = (d) => `${d.getFullYear()}-${String(d.getMonth() + 1).padStart(2, '0')}-${String(d.getDate()).padStart(2, '0')}`
  range.value = [fmt(start), fmt(end)]
}

function params() {
  return {
    start: range.value?.[0],
    end: range.value?.[1],
    dimension: dimension.value,
    departmentId: departmentId.value || undefined,
    goodsId: goodsId.value || undefined
  }
}

async function load() {
  loading.value = true
  try {
    if (['inbound', 'outbound', 'transfer', 'stocktake'].includes(tab.value)) {
      const result = await api.get(`/reports/${tab.value}`, params(), { skipBaseVersion: true })
      data.value = result || { rows: [], totals: {} }
      await nextTick()
      renderPeriodChart()
    } else if (tab.value === 'stockValue') {
      valueRows.value = await api.get('/reports/stock-value', { groupBy: groupBy.value }, { skipBaseVersion: true })
      await nextTick()
      renderCategoryChart(valueRows.value.map((r) => r.name), valueRows.value.map((r) => Number(r.amount)), '库存金额')
    } else if (tab.value === 'departmentUsage') {
      usageRows.value = await api.get('/reports/department-usage', params(), { skipBaseVersion: true })
      await nextTick()
      renderCategoryChart(usageRows.value.map((r) => r.departmentName), usageRows.value.map((r) => Number(r.qty)), '领用数量')
    } else if (tab.value === 'turnover') {
      turnoverRows.value = await api.get('/reports/turnover', params(), { skipBaseVersion: true })
      await nextTick()
      renderCategoryChart(turnoverRows.value.map((r) => r.goodsName), turnoverRows.value.map((r) => Number(r.outboundQty)), '期间出库量')
    }
  } finally {
    loading.value = false
  }
}

function ensureChart() {
  if (!chartRef.value) return null
  if (!chart) chart = echarts.init(chartRef.value)
  return chart
}

function renderPeriodChart() {
  const instance = ensureChart()
  if (!instance) return
  const rows = data.value.rows || []
  instance.setOption({
    color: ['#0f766e', '#f59e0b'],
    tooltip: { trigger: 'axis' },
    legend: { right: 0, top: 0 },
    grid: { left: 50, right: 20, top: 40, bottom: 30 },
    xAxis: { type: 'category', data: rows.map((r) => r.period), axisLabel: { color: '#64748b' } },
    yAxis: { type: 'value', splitLine: { lineStyle: { color: '#f1f5f9' } } },
    series: [
      { name: '数量', type: 'bar', barMaxWidth: 26, itemStyle: { borderRadius: [4, 4, 0, 0] }, data: rows.map((r) => Number(r.qty)) },
      { name: '金额', type: 'line', smooth: true, data: rows.map((r) => Number(r.amount)) }
    ]
  }, true)
}

function renderCategoryChart(names, values, seriesName) {
  const instance = ensureChart()
  if (!instance) return
  instance.setOption({
    color: ['#0f766e'],
    tooltip: { trigger: 'axis' },
    grid: { left: 50, right: 20, top: 30, bottom: 70 },
    xAxis: { type: 'category', data: names, axisLabel: { rotate: 30, color: '#64748b' } },
    yAxis: { type: 'value', splitLine: { lineStyle: { color: '#f1f5f9' } } },
    series: [{ name: seriesName, type: 'bar', barMaxWidth: 32, itemStyle: { borderRadius: [4, 4, 0, 0] }, data: values }]
  }, true)
}

function onTabChange() {
  load()
}

async function exportExcel() {
  const base = ['inbound', 'outbound', 'transfer', 'stocktake'].includes(tab.value)
    ? `/reports/${tab.value}`
    : tab.value === 'stockValue'
      ? '/reports/stock-value'
      : tab.value === 'departmentUsage'
        ? '/reports/department-usage'
        : '/reports/turnover'
  const query = tab.value === 'stockValue'
    ? { groupBy: groupBy.value, format: 'xlsx' }
    : { ...params(), format: 'xlsx' }
  await api.downloadGet(base, query, `${tab.value}.xlsx`)
}

async function loadOptions() {
  const [d, g] = await Promise.all([
    api.get('/departments', null, { skipBaseVersion: true }),
    api.get('/goods', { page: 1, size: 100 }, { skipBaseVersion: true })
  ])
  departments.value = d || []
  goodsOptions.value = g.records || []
}

function resize() {
  chart?.resize()
}

onMounted(async () => {
  defaultRange()
  await loadOptions()
  await load()
  window.addEventListener('resize', resize)
})

onBeforeUnmount(() => {
  window.removeEventListener('resize', resize)
  chart?.dispose()
  chart = null
})
</script>

<style scoped>
.totals {
  display: flex;
  gap: 24px;
  flex-wrap: wrap;
  margin-top: 14px;
  padding-top: 12px;
  border-top: 1px dashed var(--line);
  font-size: 13px;
  color: var(--muted);
}

.totals strong {
  color: var(--ink);
}
</style>
