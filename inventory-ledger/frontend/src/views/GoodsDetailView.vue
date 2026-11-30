<template>
  <div class="page" v-loading="loading">
    <div class="page-head">
      <div>
        <h2 class="page-title">{{ goods?.name || '货物详情' }}</h2>
        <div class="page-sub mono">{{ goods?.sku }} · {{ goods?.departmentName }}</div>
      </div>
      <div class="toolbar" style="margin: 0">
        <el-button @click="$router.push('/goods')">返回列表</el-button>
        <el-button type="primary" @click="$router.push(`/goods/${$route.params.id}/edit`)">编辑</el-button>
      </div>
    </div>

    <div class="stat-grid" v-if="goods">
      <div class="stat-card">
        <div class="stat-label">当前库存</div>
        <div class="stat-value">{{ goods.displayQty }}</div>
        <div class="stat-note">主单位精度 6 位小数</div>
      </div>
      <div class="stat-card">
        <div class="stat-label">可用库存</div>
        <div class="stat-value">{{ goods.availableDisplay }}</div>
        <div class="stat-note">排除过期 / 报废批次</div>
      </div>
      <div class="stat-card">
        <div class="stat-label">库存金额</div>
        <div class="stat-value">¥ {{ money(totals.stockValue) }}</div>
        <div class="stat-note">库存 × 单价 ¥{{ money(goods.unitPrice) }}</div>
      </div>
      <div class="stat-card">
        <div class="stat-label">有库存批次</div>
        <div class="stat-value">{{ goods.batchCount }}</div>
        <div class="stat-note">按到期日 FEFO 扣减</div>
      </div>
    </div>

    <div class="card" style="margin-top: 16px" v-if="goods">
      <div style="display: flex; gap: 20px; flex-wrap: wrap">
        <div style="display: flex; gap: 8px; flex-wrap: wrap">
          <el-image v-for="image in images" :key="image.id" :src="image.url" fit="cover"
                    :preview-src-list="images.map((i) => i.url)" preview-teleported
                    style="width: 110px; height: 110px; border-radius: 12px; border: 1px solid var(--line)" />
          <div v-if="!images.length" class="thumb" style="width: 110px; height: 110px">暂无图片</div>
        </div>
        <el-descriptions :column="2" style="flex: 1; min-width: 280px" border>
          <el-descriptions-item label="SKU">{{ goods.sku }}</el-descriptions-item>
          <el-descriptions-item label="条码">{{ goods.barcode || '-' }}</el-descriptions-item>
          <el-descriptions-item label="部门">{{ goods.departmentName }}</el-descriptions-item>
          <el-descriptions-item label="规格">{{ goods.spec || '-' }}</el-descriptions-item>
          <el-descriptions-item label="单位换算">
            {{ goods.mainUnit }}
            <template v-if="goods.minUnit"> / {{ goods.minUnit }} ×{{ goods.conversionRate }}</template>
            <template v-else>（无最小单位）</template>
          </el-descriptions-item>
          <el-descriptions-item label="存放位置">{{ goods.location }}</el-descriptions-item>
          <el-descriptions-item label="供应商">{{ goods.supplier }}</el-descriptions-item>
          <el-descriptions-item label="入库日期">{{ goods.inboundDate }}</el-descriptions-item>
          <el-descriptions-item label="保质期">{{ goods.shelfLifeDays }} 天</el-descriptions-item>
          <el-descriptions-item label="状态">
            <el-tag :type="GOODS_STATUS[goods.status]?.type">{{ GOODS_STATUS[goods.status]?.label }}</el-tag>
          </el-descriptions-item>
          <el-descriptions-item label="版本号">{{ goods.version }}</el-descriptions-item>
          <el-descriptions-item label="更新时间">{{ formatDateTime(goods.updatedAt) }}</el-descriptions-item>
        </el-descriptions>
      </div>
    </div>

    <div class="card" style="margin-top: 16px">
      <el-tabs v-model="tab">
        <el-tab-pane label="库位库存" name="stock">
          <el-table :data="stockRows" size="small">
            <el-table-column prop="location" label="库位" />
            <el-table-column label="数量（主单位）" width="200">
              <template #default="{ row }">
                {{ trimQty(row.qty) }} {{ goods?.mainUnit }}
                <span class="muted" style="font-size: 12px">
                  （{{ smartDisplay(row.qty, goods?.mainUnit, goods?.minUnit, goods?.conversionRate) }}）
                </span>
              </template>
            </el-table-column>
            <el-table-column prop="updatedAt" label="更新时间" width="180" />
          </el-table>
        </el-tab-pane>
        <el-tab-pane label="批次" name="batch">
          <el-table :data="batches" size="small">
            <el-table-column prop="batchNo" label="批次号" min-width="130" />
            <el-table-column prop="productionDate" label="生产日期" width="110" />
            <el-table-column prop="expiryDate" label="到期日期" width="110" />
            <el-table-column label="剩余天数" width="100">
              <template #default="{ row }">
                <span :style="{ color: row.daysLeft <= 0 ? '#b91c1c' : row.daysLeft <= 30 ? '#b45309' : '' }">
                  {{ row.daysLeft }} 天
                </span>
              </template>
            </el-table-column>
            <el-table-column label="当前库存" width="140">
              <template #default="{ row }">{{ trimQty(row.currentQty) }} {{ goods?.mainUnit }}</template>
            </el-table-column>
            <el-table-column prop="location" label="库位" width="90" />
            <el-table-column label="状态" width="90">
              <template #default="{ row }">
                <el-tag :type="BATCH_STATUS[row.status]?.type" effect="light">
                  {{ BATCH_STATUS[row.status]?.label || row.status }}
                </el-tag>
              </template>
            </el-table-column>
          </el-table>
        </el-tab-pane>
        <el-tab-pane label="最近流水" name="flow">
          <el-table :data="flows" size="small">
            <el-table-column prop="createdAt" label="时间" width="165" />
            <el-table-column label="类型" width="90">
              <template #default="{ row }">{{ BIZ_TYPE[row.bizType] || row.bizType }}</template>
            </el-table-column>
            <el-table-column label="变化" width="110" align="right">
              <template #default="{ row }">
                <span :style="{ color: Number(row.changeQty) < 0 ? '#b91c1c' : '#15803d', fontWeight: 600 }">
                  {{ Number(row.changeQty) > 0 ? '+' : '' }}{{ trimQty(row.changeQty) }}
                </span>
              </template>
            </el-table-column>
            <el-table-column label="操作前/后" width="200">
              <template #default="{ row }">
                {{ trimQty(row.beforeQty) }} → {{ trimQty(row.afterQty) }}
              </template>
            </el-table-column>
            <el-table-column prop="batchNo" label="批次" width="130" />
            <el-table-column prop="location" label="库位" width="90" />
            <el-table-column prop="operatorName" label="操作人" width="110" />
            <el-table-column prop="reason" label="原因" min-width="160" show-overflow-tooltip />
          </el-table>
        </el-tab-pane>
      </el-tabs>
    </div>
  </div>
</template>

<script setup>
import { onMounted, ref, watch } from 'vue'
import { useRoute } from 'vue-router'
import { api } from '../api/http'
import { useSyncStore } from '../stores/sync'
import {
  BATCH_STATUS, BIZ_TYPE, GOODS_STATUS, formatDateTime, money, smartDisplay, trimQty
} from '../utils/format'

const route = useRoute()
const sync = useSyncStore()
const loading = ref(false)
const goods = ref(null)
const images = ref([])
const stockRows = ref([])
const batches = ref([])
const flows = ref([])
const totals = ref({})
const tab = ref('stock')

async function load() {
  loading.value = true
  try {
    const detail = await api.get(`/goods/${route.params.id}`, null, { skipBaseVersion: true })
    goods.value = detail.goods
    images.value = detail.images || []
    stockRows.value = detail.stockRows || []
    batches.value = detail.batches || []
    flows.value = detail.flows || []
    totals.value = detail.totals || {}
  } finally {
    loading.value = false
  }
}

onMounted(load)
watch(() => sync.revision, load)
</script>
