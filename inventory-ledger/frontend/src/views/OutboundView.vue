<template>
  <div class="page">
    <div class="page-head">
      <div>
        <h2 class="page-title">出库管理</h2>
        <div class="page-sub">员工申请 · FEFO 批次扣减 · 库存不足差额提示</div>
      </div>
      <el-button :loading="loading" @click="reload">
        <el-icon><Refresh /></el-icon>&nbsp;刷新
      </el-button>
    </div>

    <div class="card">
      <div class="toolbar">
        <el-input v-model="keyword" placeholder="搜索申请单号 / 货物 / 申请人" clearable
                  style="width: 260px" @keyup.enter="search" @clear="search" />
        <el-select v-model="status" placeholder="全部状态" clearable style="width: 140px" @change="search">
          <el-option label="待审核" value="PENDING" />
          <el-option label="已批准" value="APPROVED" />
          <el-option label="已驳回" value="REJECTED" />
          <el-option label="草稿" value="DRAFT" />
          <el-option label="已取消" value="CANCELLED" />
        </el-select>
        <el-button type="primary" plain @click="search">查询</el-button>
        <div class="spacer"></div>
        <el-tag type="warning" effect="plain">待审核 {{ pendingCount }}</el-tag>
      </div>

      <div class="table-wrap">
        <el-table :data="rows" v-loading="loading" size="default">
          <el-table-column prop="requestNo" label="申请单号" min-width="190" class-name="mono" />
          <el-table-column prop="goodsName" label="货物" min-width="140" show-overflow-tooltip />
          <el-table-column label="申请数量" width="150">
            <template #default="{ row }">
              <div class="qty">{{ row.displayTotal }}</div>
              <div class="muted mono" style="font-size: 11px">{{ trimQty(row.totalMainQty) }} {{ row.mainUnit }}</div>
            </template>
          </el-table-column>
          <el-table-column prop="departmentName" label="领用部门" width="110" />
          <el-table-column prop="requesterName" label="申请人" width="110" />
          <el-table-column prop="applyTime" label="申请时间" width="165" />
          <el-table-column label="状态" width="100">
            <template #default="{ row }">
              <el-tag :type="REQUEST_STATUS[row.status]?.type" effect="light">
                {{ REQUEST_STATUS[row.status]?.label || row.status }}
              </el-tag>
            </template>
          </el-table-column>
          <el-table-column prop="reason" label="原因" min-width="150" show-overflow-tooltip />
          <el-table-column label="操作" width="170" fixed="right">
            <template #default="{ row }">
              <el-button link type="primary" @click="openDetail(row)">详情</el-button>
              <el-button v-if="row.status === 'PENDING'" link type="warning" @click="openReview(row)">
                审核
              </el-button>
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

    <el-dialog v-model="detailVisible" title="申请详情" width="560px">
      <el-descriptions v-if="current" :column="1" border>
        <el-descriptions-item label="申请单号"><span class="mono">{{ current.requestNo }}</span></el-descriptions-item>
        <el-descriptions-item label="货物">{{ current.goodsName }}</el-descriptions-item>
        <el-descriptions-item label="申请数量">
          {{ current.displayTotal }}（{{ trimQty(current.totalMainQty) }} {{ current.mainUnit }}）
        </el-descriptions-item>
        <el-descriptions-item label="可用库存">{{ current.availableDisplay }}</el-descriptions-item>
        <el-descriptions-item label="领用部门">{{ current.departmentName }}</el-descriptions-item>
        <el-descriptions-item label="申请人">{{ current.requesterName }}</el-descriptions-item>
        <el-descriptions-item label="申请时间">{{ current.applyTime || '-' }}</el-descriptions-item>
        <el-descriptions-item label="原因">{{ current.reason || '-' }}</el-descriptions-item>
        <el-descriptions-item label="状态">
          <el-tag :type="REQUEST_STATUS[current.status]?.type">{{ REQUEST_STATUS[current.status]?.label }}</el-tag>
        </el-descriptions-item>
        <el-descriptions-item v-if="current.rejectReason" label="驳回原因">
          {{ current.rejectReason }}
        </el-descriptions-item>
      </el-descriptions>
    </el-dialog>

    <el-dialog v-model="reviewVisible" title="出库审核" width="580px">
      <div v-if="current">
        <div class="review-box">
          <div style="font-weight: 700; font-size: 16px">{{ current.goodsName }}</div>
          <div class="muted" style="margin-top: 4px">
            申请 {{ current.displayTotal }} · 可用库存 {{ current.availableDisplay }}
          </div>
          <div class="muted" style="margin-top: 2px">
            申请人 {{ current.requesterName }} · {{ current.departmentName }}
          </div>
          <div style="margin-top: 8px; font-size: 13px">原因：{{ current.reason || '未填写' }}</div>
        </div>
        <el-alert v-if="Number(current.availableQty) < Number(current.totalMainQty)" type="warning"
                  :closable="false" show-icon style="margin: 12px 0">
          可用库存低于申请数量，审核通过将失败并返回库存差额。
        </el-alert>
        <el-input v-model="rejectReason" type="textarea" :rows="3" maxlength="200" show-word-limit
                  placeholder="驳回原因必填（1-200 字），仅驳回时使用" style="margin-top: 12px" />
      </div>
      <template #footer>
        <el-button @click="reviewVisible = false">取消</el-button>
        <el-button type="danger" plain :loading="acting" @click="reject">驳回</el-button>
        <el-button type="primary" :loading="acting" @click="approve">审核通过</el-button>
      </template>
    </el-dialog>
  </div>
</template>

<script setup>
import { computed, onMounted, ref, watch } from 'vue'
import { useRoute } from 'vue-router'
import { ElMessage } from 'element-plus'
import { api } from '../api/http'
import { useSyncStore } from '../stores/sync'
import { REQUEST_STATUS, trimQty } from '../utils/format'

const route = useRoute()
const sync = useSyncStore()
const rows = ref([])
const total = ref(0)
const pendingCount = ref(0)
const page = ref(1)
const size = ref(10)
const keyword = ref('')
const status = ref('')
const loading = ref(false)
const detailVisible = ref(false)
const reviewVisible = ref(false)
const current = ref(null)
const rejectReason = ref('')
const acting = ref(false)

async function reload() {
  loading.value = true
  try {
    const [data, pending] = await Promise.all([
      api.get('/outbound-requests', {
        keyword: keyword.value || undefined,
        status: status.value || undefined,
        page: page.value,
        size: size.value
      }, { skipBaseVersion: true }),
      api.get('/outbound-requests/pending', { page: 1, size: 1 }, { skipBaseVersion: true })
    ])
    rows.value = data.records || []
    total.value = Number(data.total || 0)
    pendingCount.value = Number(pending.total || 0)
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

function openDetail(row) {
  current.value = row
  detailVisible.value = true
}

function openReview(row) {
  current.value = row
  rejectReason.value = ''
  reviewVisible.value = true
}

async function approve() {
  if (!current.value) return
  acting.value = true
  try {
    await api.post(`/outbound-requests/${current.value.id}/approve`)
    ElMessage.success('审核通过，已按 FEFO 扣减批次库存')
    reviewVisible.value = false
    reload()
  } catch (err) {
    // 库存不足等业务错误由请求层提示
  } finally {
    acting.value = false
  }
}

async function reject() {
  if (!current.value) return
  const reason = rejectReason.value.trim()
  if (!reason || reason.length > 200) {
    ElMessage.error('请填写 1-200 字的驳回原因')
    return
  }
  acting.value = true
  try {
    await api.post(`/outbound-requests/${current.value.id}/reject`, { reason })
    ElMessage.success('已驳回并通知申请人')
    reviewVisible.value = false
    reload()
  } finally {
    acting.value = false
  }
}

onMounted(() => {
  if (route.query.status) {
    status.value = String(route.query.status)
  }
  reload()
})

watch(() => route.query.status, (value) => {
  status.value = value ? String(value) : ''
  page.value = 1
  reload()
})

watch(() => sync.revision, reload)
</script>

<style scoped>
.review-box {
  background: #f8fafc;
  border: 1px solid var(--line);
  border-radius: 12px;
  padding: 14px;
}
</style>
