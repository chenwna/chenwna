<template>
  <div class="page">
    <div class="page-head">
      <div>
        <h2 class="page-title">库存流水</h2>
        <div class="page-sub">入库 · 出库 · 调拨 · 盘点 · 报废，全量可追溯</div>
      </div>
      <el-button :loading="loading" @click="reload">刷新</el-button>
    </div>

    <div class="card">
      <div class="toolbar">
        <el-select v-model="goodsId" placeholder="全部货物" clearable filterable style="width: 220px" @change="search">
          <el-option v-for="g in goodsOptions" :key="g.id" :label="`${g.sku} · ${g.name}`" :value="g.id" />
        </el-select>
        <el-select v-model="bizType" placeholder="全部类型" clearable style="width: 140px" @change="search">
          <el-option v-for="(label, key) in BIZ_TYPE" :key="key" :label="label" :value="key" />
        </el-select>
        <el-date-picker v-model="range" type="daterange" value-format="YYYY-MM-DD"
                        start-placeholder="开始日期" end-placeholder="结束日期" style="width: 260px"
                        @change="search" />
        <el-button type="primary" plain @click="search">查询</el-button>
      </div>

      <div class="table-wrap">
        <el-table :data="rows" v-loading="loading" size="small">
          <el-table-column prop="createdAt" label="时间" width="165" />
          <el-table-column label="类型" width="95">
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
          <el-table-column label="操作前" width="110" align="right">
            <template #default="{ row }">{{ trimQty(row.beforeQty) }}</template>
          </el-table-column>
          <el-table-column label="操作后" width="110" align="right">
            <template #default="{ row }">{{ trimQty(row.afterQty) }}</template>
          </el-table-column>
          <el-table-column prop="batchNo" label="批次" width="130" />
          <el-table-column prop="location" label="库位" width="90" />
          <el-table-column prop="operatorName" label="操作人" width="110" />
          <el-table-column prop="reason" label="原因说明" min-width="190" show-overflow-tooltip />
        </el-table>
      </div>
      <div style="display: flex; justify-content: flex-end; margin-top: 12px">
        <el-pagination background layout="total, prev, pager, next, sizes" :total="total"
                       :current-page="page" :page-size="size" :page-sizes="[20, 50, 100]"
                       @current-change="onPage" @size-change="onSize" />
      </div>
    </div>
  </div>
</template>

<script setup>
import { onMounted, ref, watch } from 'vue'
import { api } from '../api/http'
import { useSyncStore } from '../stores/sync'
import { BIZ_TYPE, trimQty } from '../utils/format'

const sync = useSyncStore()
const rows = ref([])
const total = ref(0)
const page = ref(1)
const size = ref(20)
const goodsId = ref(null)
const bizType = ref('')
const range = ref([])
const loading = ref(false)
const goodsOptions = ref([])

async function reload() {
  loading.value = true
  try {
    const data = await api.get('/stock-flows', {
      goodsId: goodsId.value || undefined,
      bizType: bizType.value || undefined,
      start: range.value?.[0] || undefined,
      end: range.value?.[1] || undefined,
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

async function loadGoods() {
  const data = await api.get('/goods', { page: 1, size: 100 }, { skipBaseVersion: true })
  goodsOptions.value = data.records || []
}

onMounted(async () => {
  await Promise.all([reload(), loadGoods()])
})

watch(() => sync.revision, reload)
</script>
