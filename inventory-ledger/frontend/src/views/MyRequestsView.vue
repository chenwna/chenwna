<template>
  <div class="page">
    <div class="page-head">
      <div>
        <h2 class="page-title">我的出库申请</h2>
        <div class="page-sub">草稿可修改；待审核可撤回后修改；已批准不可修改</div>
      </div>
      <el-button type="primary" @click="$router.push('/my-requests/new')">
        <el-icon><Plus /></el-icon>&nbsp;新建申请
      </el-button>
    </div>

    <div class="card">
      <div class="toolbar">
        <el-select v-model="status" placeholder="全部状态" clearable style="width: 140px" @change="search">
          <el-option label="草稿" value="DRAFT" />
          <el-option label="待审核" value="PENDING" />
          <el-option label="已驳回" value="REJECTED" />
          <el-option label="已批准" value="APPROVED" />
          <el-option label="已取消" value="CANCELLED" />
        </el-select>
        <el-button :loading="loading" @click="reload">刷新</el-button>
        <div class="spacer"></div>
        <span class="muted" style="font-size: 12px">共 {{ total }} 条</span>
      </div>

      <div class="table-wrap">
        <el-table :data="rows" v-loading="loading" size="default">
          <el-table-column prop="requestNo" label="申请单号" min-width="190" class-name="mono" />
          <el-table-column prop="goodsName" label="货物" min-width="140" show-overflow-tooltip />
          <el-table-column label="数量" width="160">
            <template #default="{ row }">
              <div class="qty">{{ row.displayTotal }}</div>
              <div class="muted mono" style="font-size: 11px">{{ trimQty(row.totalMainQty) }} {{ row.mainUnit }}</div>
            </template>
          </el-table-column>
          <el-table-column prop="departmentName" label="领用部门" width="110" />
          <el-table-column prop="applyTime" label="提交时间" width="165">
            <template #default="{ row }">{{ row.applyTime || '-' }}</template>
          </el-table-column>
          <el-table-column label="状态" width="100">
            <template #default="{ row }">
              <el-tag :type="REQUEST_STATUS[row.status]?.type" effect="light">
                {{ REQUEST_STATUS[row.status]?.label || row.status }}
              </el-tag>
            </template>
          </el-table-column>
          <el-table-column label="驳回原因" min-width="150" show-overflow-tooltip>
            <template #default="{ row }">{{ row.rejectReason || '-' }}</template>
          </el-table-column>
          <el-table-column label="操作" width="220" fixed="right">
            <template #default="{ row }">
              <el-button link type="primary" @click="openDetail(row)">详情</el-button>
              <el-button v-if="row.status === 'DRAFT'" link type="primary"
                         @click="$router.push(`/my-requests/${row.id}`)">编辑</el-button>
              <el-button v-if="row.status === 'DRAFT' || row.status === 'REJECTED'" link type="success"
                         @click="submit(row)">提交</el-button>
              <el-button v-if="row.status === 'PENDING'" link type="warning" @click="withdraw(row)">撤回</el-button>
              <el-button v-if="row.status !== 'APPROVED' && row.status !== 'CANCELLED'" link type="danger"
                         @click="cancel(row)">取消</el-button>
            </template>
          </el-table-column>
        </el-table>
      </div>
      <div style="display: flex; justify-content: flex-end; margin-top: 12px">
        <el-pagination background layout="total, prev, pager, next" :total="total"
                       :current-page="page" :page-size="size" @current-change="onPage" />
      </div>
    </div>

    <el-dialog v-model="detailVisible" title="申请详情" width="560px">
      <el-descriptions v-if="current" :column="1" border>
        <el-descriptions-item label="申请单号"><span class="mono">{{ current.requestNo }}</span></el-descriptions-item>
        <el-descriptions-item label="货物">{{ current.goodsName }}</el-descriptions-item>
        <el-descriptions-item label="申请数量">
          {{ current.displayTotal }}（{{ trimQty(current.totalMainQty) }} {{ current.mainUnit }}）
        </el-descriptions-item>
        <el-descriptions-item label="领用部门">{{ current.departmentName }}</el-descriptions-item>
        <el-descriptions-item label="申请时间">{{ current.applyTime || '-' }}</el-descriptions-item>
        <el-descriptions-item label="原因">{{ current.reason || '-' }}</el-descriptions-item>
        <el-descriptions-item label="当前状态">
          <el-tag :type="REQUEST_STATUS[current.status]?.type">{{ REQUEST_STATUS[current.status]?.label }}</el-tag>
        </el-descriptions-item>
        <el-descriptions-item v-if="current.rejectReason" label="驳回原因">{{ current.rejectReason }}</el-descriptions-item>
      </el-descriptions>
    </el-dialog>
  </div>
</template>

<script setup>
import { onMounted, ref, watch } from 'vue'
import { ElMessage, ElMessageBox } from 'element-plus'
import { api } from '../api/http'
import { useSyncStore } from '../stores/sync'
import { REQUEST_STATUS, trimQty } from '../utils/format'

const sync = useSyncStore()
const rows = ref([])
const total = ref(0)
const page = ref(1)
const size = 10
const status = ref('')
const loading = ref(false)
const detailVisible = ref(false)
const current = ref(null)

async function reload() {
  loading.value = true
  try {
    const data = await api.get('/outbound-requests', {
      status: status.value || undefined,
      page: page.value,
      size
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

function openDetail(row) {
  current.value = row
  detailVisible.value = true
}

async function submit(row) {
  try {
    await ElMessageBox.confirm(`确认提交出库申请「${row.goodsName}」？提交后进入待审核。`, '提交确认')
  } catch (ignored) {
    return
  }
  await api.post(`/outbound-requests/${row.id}/submit`)
  ElMessage.success('已提交，管理员将收到提醒')
  reload()
}

async function withdraw(row) {
  try {
    await ElMessageBox.confirm('撤回后申请回到草稿状态，可修改后重新提交。', '撤回确认')
  } catch (ignored) {
    return
  }
  await api.post(`/outbound-requests/${row.id}/withdraw`)
  ElMessage.success('已撤回')
  reload()
}

async function cancel(row) {
  try {
    await ElMessageBox.confirm('确认取消该出库申请？', '取消确认', { type: 'warning' })
  } catch (ignored) {
    return
  }
  await api.post(`/outbound-requests/${row.id}/cancel`)
  ElMessage.success('已取消')
  reload()
}

onMounted(reload)
watch(() => sync.revision, reload)
</script>
