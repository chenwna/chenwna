<template>
  <div class="page">
    <div class="page-head">
      <div>
        <h2 class="page-title">货物台账</h2>
        <div class="page-sub">SKU 唯一 · 主单位/最小单位换算 · 图片与导入导出</div>
      </div>
      <div class="toolbar" style="margin: 0">
        <el-button type="primary" @click="$router.push('/goods/new')">
          <el-icon><Plus /></el-icon>&nbsp;新增货物
        </el-button>
        <el-button @click="importVisible = true">
          <el-icon><UploadFilled /></el-icon>&nbsp;批量导入
        </el-button>
        <el-button @click="exportExcel">
          <el-icon><Download /></el-icon>&nbsp;导出 Excel
        </el-button>
        <el-button type="danger" plain :disabled="!selected.length" @click="batchDelete">
          批量删除（{{ selected.length }}）
        </el-button>
      </div>
    </div>

    <div class="card">
      <div class="toolbar">
        <el-input v-model="query.keyword" placeholder="搜索 SKU / 名称 / 条码" clearable
                  style="width: 240px" @keyup.enter="reload" @clear="reload" />
        <el-select v-model="query.departmentId" placeholder="全部部门" clearable style="width: 160px" @change="reload">
          <el-option v-for="d in departments" :key="d.id" :label="d.name" :value="d.id" />
        </el-select>
        <el-select v-model="query.status" placeholder="全部状态" clearable style="width: 130px" @change="reload">
          <el-option label="在库" value="IN_STOCK" />
          <el-option label="停用" value="DISABLED" />
          <el-option label="报废" value="SCRAPPED" />
        </el-select>
        <el-button type="primary" plain @click="reload">查询</el-button>
        <div class="spacer"></div>
        <span class="muted" style="font-size: 12px">共 {{ total }} 条</span>
      </div>

      <div class="table-wrap">
        <el-table :data="rows" v-loading="loading" size="default" @selection-change="onSelect">
          <el-table-column type="selection" width="44" :selectable="() => true" />
          <el-table-column label="图片" width="64">
            <template #default="{ row }">
              <el-image v-if="row.coverImage" :src="row.coverImage" fit="cover"
                        style="width: 38px; height: 38px; border-radius: 8px" />
              <div v-else class="thumb">无图</div>
            </template>
          </el-table-column>
          <el-table-column label="SKU" min-width="130">
            <template #default="{ row }">
              <el-link type="primary" class="mono" @click="$router.push(`/goods/${row.id}`)">
                {{ row.sku }}
              </el-link>
            </template>
          </el-table-column>
          <el-table-column prop="name" label="名称" min-width="150" show-overflow-tooltip />
          <el-table-column prop="departmentName" label="部门" width="100" />
          <el-table-column label="单位 / 换算" min-width="130">
            <template #default="{ row }">
              {{ row.mainUnit }}
              <template v-if="row.minUnit"> / {{ row.minUnit }} ×{{ row.conversionRate }}</template>
            </template>
          </el-table-column>
          <el-table-column prop="location" label="库位" width="90" />
          <el-table-column label="单价" width="100" align="right">
            <template #default="{ row }">¥ {{ money(row.unitPrice) }}</template>
          </el-table-column>
          <el-table-column label="库存（主单位）" width="150">
            <template #default="{ row }">
              <div class="qty">{{ row.displayQty }}</div>
              <div class="muted" style="font-size: 11px">可用 {{ row.availableDisplay }}</div>
            </template>
          </el-table-column>
          <el-table-column label="状态" width="90">
            <template #default="{ row }">
              <el-tag :type="GOODS_STATUS[row.status]?.type" effect="light">
                {{ GOODS_STATUS[row.status]?.label || row.status }}
              </el-tag>
            </template>
          </el-table-column>
          <el-table-column label="操作" width="170" fixed="right">
            <template #default="{ row }">
              <el-button link type="primary" @click="$router.push(`/goods/${row.id}`)">详情</el-button>
              <el-button link type="primary" @click="$router.push(`/goods/${row.id}/edit`)">编辑</el-button>
              <el-button link type="danger" @click="remove(row)">删除</el-button>
            </template>
          </el-table-column>
        </el-table>
      </div>

      <div style="display: flex; justify-content: flex-end; margin-top: 12px">
        <el-pagination background layout="total, prev, pager, next, sizes"
                       :total="total" :current-page="query.page" :page-size="query.size"
                       :page-sizes="[10, 20, 50]" @current-change="onPage" @size-change="onSize" />
      </div>
    </div>

    <el-dialog v-model="importVisible" title="批量导入货物" width="620px" @closed="importResult = null">
      <el-alert type="info" :closable="false" show-icon style="margin-bottom: 12px">
        支持 .xlsx；列顺序：SKU、条码、名称、部门、规格、主单位、最小单位、换算率、存放位置、单价、供应商、入库日期、保质期(天)、状态。
        失败行不影响成功行。
      </el-alert>
      <el-upload drag :auto-upload="false" :limit="1" accept=".xlsx" :on-change="onImportFile" :file-list="fileList">
        <el-icon class="el-icon--upload"><UploadFilled /></el-icon>
        <div class="el-upload__text">拖拽 Excel 到此处，或<em>点击选择</em></div>
      </el-upload>
      <div v-if="importResult" style="margin-top: 14px">
        <el-alert :type="importResult.failCount ? 'warning' : 'success'" :closable="false" show-icon>
          成功 {{ importResult.successCount }} 行，失败 {{ importResult.failCount }} 行
        </el-alert>
        <el-table v-if="importResult.errors?.length" :data="importResult.errors" size="small" style="margin-top: 10px">
          <el-table-column prop="row" label="行号" width="80" />
          <el-table-column prop="message" label="失败原因" />
        </el-table>
      </div>
      <template #footer>
        <el-button @click="importVisible = false">关闭</el-button>
        <el-button type="primary" :loading="importing" :disabled="!importFile" @click="doImport">开始导入</el-button>
      </template>
    </el-dialog>
  </div>
</template>

<script setup>
import { onMounted, reactive, ref, watch } from 'vue'
import { ElMessage, ElMessageBox } from 'element-plus'
import { api } from '../api/http'
import { useSyncStore } from '../stores/sync'
import { GOODS_STATUS, money } from '../utils/format'

const sync = useSyncStore()
const rows = ref([])
const total = ref(0)
const loading = ref(false)
const departments = ref([])
const selected = ref([])
const query = reactive({ keyword: '', departmentId: null, status: '', page: 1, size: 10 })
const importVisible = ref(false)
const importing = ref(false)
const importFile = ref(null)
const fileList = ref([])
const importResult = ref(null)

async function loadDepartments() {
  departments.value = await api.get('/departments', { all: true }, { skipBaseVersion: true })
}

async function reload() {
  loading.value = true
  try {
    const data = await api.get('/goods', {
      keyword: query.keyword || undefined,
      departmentId: query.departmentId || undefined,
      status: query.status || undefined,
      page: query.page,
      size: query.size
    }, { skipBaseVersion: true })
    rows.value = data.records || []
    total.value = Number(data.total || 0)
  } finally {
    loading.value = false
  }
}

function onPage(page) {
  query.page = page
  reload()
}

function onSize(size) {
  query.size = size
  query.page = 1
  reload()
}

function onSelect(selection) {
  selected.value = selection.map((row) => row.id)
}

async function remove(row) {
  try {
    await ElMessageBox.confirm(
      `确认删除货物「${row.name}」？存在库存或历史流水的货物只能停用。`,
      '删除确认',
      { type: 'warning', confirmButtonText: '确认删除', cancelButtonText: '取消' }
    )
  } catch (ignored) {
    return
  }
  await api.delete(`/goods/${row.id}`)
  ElMessage.success('删除成功')
  reload()
}

async function batchDelete() {
  try {
    await ElMessageBox.confirm(
      `将批量删除 ${selected.value.length} 个货物。仅“无库存、无流水且已停用”的货物可删除，是否继续？`,
      '批量删除二次确认',
      { type: 'warning', confirmButtonText: '确认删除', cancelButtonText: '取消' }
    )
  } catch (ignored) {
    return
  }
  const result = await api.post('/goods/batch-delete', { ids: selected.value })
  if (result.failed?.length) {
    ElMessageBox.alert(
      result.failed.map((f) => `${f.name || f.id}：${f.reason}`).join('\n'),
      `已删除 ${result.deleted} 条，失败 ${result.failed.length} 条`,
      { type: 'warning' }
    )
  } else {
    ElMessage.success(`已删除 ${result.deleted} 条`)
  }
  selected.value = []
  reload()
}

async function exportExcel() {
  await api.download('/goods/export', {
    keyword: query.keyword || undefined,
    departmentId: query.departmentId || undefined,
    status: query.status || undefined
  }, 'goods.xlsx')
}

function onImportFile(uploadFile) {
  importFile.value = uploadFile.raw
}

async function doImport() {
  if (!importFile.value) return
  importing.value = true
  importResult.value = null
  try {
    const form = new FormData()
    form.append('file', importFile.value)
    importResult.value = await api.post('/goods/import', form)
    if (importResult.value.successCount > 0) {
      reload()
    }
  } finally {
    importing.value = false
  }
}

onMounted(async () => {
  await loadDepartments()
  await reload()
})

watch(() => sync.revision, () => reload())
</script>
