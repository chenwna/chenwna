<template>
  <div class="page">
    <div class="page-head">
      <div>
        <h2 class="page-title">批次管理</h2>
        <div class="page-sub">FEFO 出库顺序 · 临期/过期预警 · 报废与作废</div>
      </div>
    </div>

    <div class="card">
      <div class="toolbar">
        <el-input v-model="keyword" placeholder="搜索批次号" clearable style="width: 200px"
                  @keyup.enter="search" @clear="search" />
        <el-select v-model="status" placeholder="全部状态" clearable style="width: 130px" @change="search">
          <el-option label="正常" value="NORMAL" />
          <el-option label="临期" value="EXPIRING" />
          <el-option label="过期" value="EXPIRED" />
          <el-option label="已报废" value="SCRAPPED" />
          <el-option label="已作废" value="VOID" />
        </el-select>
        <el-checkbox v-model="expiringOnly" @change="search">只看临期/过期</el-checkbox>
        <el-button :loading="loading" @click="reload">刷新</el-button>
      </div>

      <div class="table-wrap">
        <el-table :data="rows" v-loading="loading" size="small">
          <el-table-column prop="goodsName" label="货物" min-width="140" show-overflow-tooltip />
          <el-table-column prop="batchNo" label="批次号" min-width="140" />
          <el-table-column prop="productionDate" label="生产日期" width="110" />
          <el-table-column prop="expiryDate" label="到期日期" width="110" />
          <el-table-column label="剩余天数" width="100">
            <template #default="{ row }">
              <span :style="{ color: row.daysLeft <= 0 ? '#b91c1c' : row.daysLeft <= 30 ? '#b45309' : '' }">
                {{ row.daysLeft }} 天
              </span>
            </template>
          </el-table-column>
          <el-table-column label="当前库存" width="150">
            <template #default="{ row }">
              <div class="qty">{{ row.displayQty }}</div>
              <div class="muted mono" style="font-size: 11px">{{ trimQty(row.currentQty) }} {{ row.mainUnit }}</div>
            </template>
          </el-table-column>
          <el-table-column prop="location" label="库位" width="90" />
          <el-table-column label="状态" width="100">
            <template #default="{ row }">
              <el-tag :type="BATCH_STATUS[row.status]?.type" effect="light">
                {{ BATCH_STATUS[row.status]?.label || row.status }}
              </el-tag>
            </template>
          </el-table-column>
          <el-table-column label="操作" width="140" fixed="right">
            <template #default="{ row }">
              <el-button v-if="['EXPIRING', 'EXPIRED'].includes(row.status) && Number(row.currentQty) > 0"
                         link type="danger" @click="scrap(row)">报废</el-button>
              <el-button v-if="Number(row.currentQty) === 0 && row.status !== 'VOID'"
                         link type="info" @click="voidBatch(row)">作废</el-button>
            </template>
          </el-table-column>
        </el-table>
      </div>
      <div style="display: flex; justify-content: flex-end; margin-top: 12px">
        <el-pagination background layout="total, prev, pager, next, sizes" :total="total"
                       :current-page="page" :page-size="size" :page-sizes="[10, 20, 50]"
                       @current-change="onPage" @size-change="onSize" />
      </div>
    </div>
  </div>
</template>

<script setup>
import { onMounted, ref, watch } from 'vue'
import { useRoute } from 'vue-router'
import { ElMessage, ElMessageBox } from 'element-plus'
import { api } from '../api/http'
import { useSyncStore } from '../stores/sync'
import { BATCH_STATUS, trimQty } from '../utils/format'

const route = useRoute()
const sync = useSyncStore()
const rows = ref([])
const total = ref(0)
const page = ref(1)
const size = ref(10)
const keyword = ref('')
const status = ref('')
const expiringOnly = ref(false)
const loading = ref(false)

async function reload() {
  loading.value = true
  try {
    const data = await api.get('/batches', {
      keyword: keyword.value || undefined,
      status: status.value || undefined,
      expiringOnly: expiringOnly.value || undefined,
      page: page.value,
      size: size.value
    }, { skipBaseVersion: true })
    rows.value = data.records || []
    total.value = Number(data.total || 0)
  } finally {
    loading.value = false
  }
}

function search() {
  page.value = 1
  reload()
}

function onPage(value) {
  page.value = value
  reload()
}

function onSize(value) {
  size.value = value
  page.value = 1
  reload()
}

async function scrap(row) {
  let reason
  try {
    const result = await ElMessageBox.prompt(
      `确认报废批次「${row.batchNo}」，数量 ${row.displayQty}？库存将扣减并生成报废流水。`,
      '批次报废',
      {
        type: 'warning',
        inputPlaceholder: '报废原因（默认：过期批次报废）',
        inputValue: '过期批次报废',
        inputValidator: (value) => (value && value.length <= 500) || '原因长度需为 1-500 字'
      }
    )
    reason = result.value
  } catch (ignored) {
    return
  }
  await api.patch(`/batches/${row.id}`, { action: 'SCRAP', reason })
  ElMessage.success('已报废')
  reload()
}

async function voidBatch(row) {
  try {
    await ElMessageBox.confirm(`确认作废批次「${row.batchNo}」？作废后不可恢复。`, '作废确认', { type: 'warning' })
  } catch (ignored) {
    return
  }
  await api.patch(`/batches/${row.id}`, { action: 'VOID', reason: '批次作废' })
  ElMessage.success('已作废')
  reload()
}

onMounted(() => {
  if (route.query.expiringOnly === 'true') {
    expiringOnly.value = true
  }
  reload()
})

watch(() => sync.revision, reload)
</script>
