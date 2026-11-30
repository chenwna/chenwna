<template>
  <div class="page">
    <div class="page-head">
      <div>
        <h2 class="page-title">库存盘点</h2>
        <div class="page-sub">按货物 / 库位 / 批次盘点，差异自动调整库存并生成流水</div>
      </div>
      <el-button type="primary" @click="openDialog">
        <el-icon><Plus /></el-icon>&nbsp;新建盘点
      </el-button>
    </div>

    <div class="card">
      <div class="table-wrap">
        <el-table :data="rows" v-loading="loading" size="small">
          <el-table-column prop="orderNo" label="盘点单号" min-width="190" class-name="mono" />
          <el-table-column prop="goodsName" label="货物" min-width="140" show-overflow-tooltip />
          <el-table-column prop="scopeType" label="范围" width="90">
            <template #default="{ row }">
              {{ { GOODS: '货物', LOCATION: '库位', BATCH: '批次' }[row.scopeType] || row.scopeType }}
            </template>
          </el-table-column>
          <el-table-column prop="scopeValue" label="范围值" width="120" />
          <el-table-column label="账面" width="110" align="right">
            <template #default="{ row }">{{ trimQty(row.bookQty) }}</template>
          </el-table-column>
          <el-table-column label="实盘" width="110" align="right">
            <template #default="{ row }">{{ trimQty(row.actualQty) }}</template>
          </el-table-column>
          <el-table-column label="差异" width="110" align="right">
            <template #default="{ row }">
              <span :style="{ color: Number(row.diffQty) < 0 ? '#b91c1c' : Number(row.diffQty) > 0 ? '#15803d' : '', fontWeight: 600 }">
                {{ Number(row.diffQty) > 0 ? '+' : '' }}{{ trimQty(row.diffQty) }}
              </span>
            </template>
          </el-table-column>
          <el-table-column prop="reason" label="差异原因" min-width="160" show-overflow-tooltip />
          <el-table-column prop="operatorName" label="盘点人" width="110" />
          <el-table-column prop="createdAt" label="时间" width="165" />
        </el-table>
      </div>
      <div style="display: flex; justify-content: flex-end; margin-top: 12px">
        <el-pagination background layout="total, prev, pager, next" :total="total"
                       :current-page="page" :page-size="size" @current-change="onPage" />
      </div>
    </div>

    <el-dialog v-model="dialogVisible" title="新建盘点" width="580px">
      <el-form ref="formRef" :model="form" :rules="rules" label-width="100px">
        <el-form-item label="盘点范围" prop="scopeType">
          <el-radio-group v-model="form.scopeType" @change="onScopeChange">
            <el-radio-button label="GOODS">按货物</el-radio-button>
            <el-radio-button label="LOCATION">按库位</el-radio-button>
            <el-radio-button label="BATCH">按批次</el-radio-button>
          </el-radio-group>
        </el-form-item>
        <el-form-item label="货物" prop="goodsId">
          <el-select v-model="form.goodsId" filterable placeholder="选择货物" style="width: 100%"
                     @change="onGoodsChange">
            <el-option v-for="g in goodsOptions" :key="g.id" :label="`${g.sku} · ${g.name}`" :value="g.id" />
          </el-select>
        </el-form-item>
        <el-form-item v-if="form.scopeType === 'LOCATION'" label="库位" prop="location">
          <el-select v-model="form.location" placeholder="选择库位" style="width: 100%" @change="updateBook">
            <el-option v-for="s in stockRows" :key="s.location" :label="`${s.location}（${trimQty(s.qty)}）`"
                       :value="s.location" />
          </el-select>
        </el-form-item>
        <el-form-item v-if="form.scopeType === 'BATCH'" label="批次号" prop="batchNo">
          <el-select v-model="form.batchNo" placeholder="选择批次" style="width: 100%" @change="updateBook">
            <el-option v-for="b in batchRows" :key="b.id" :label="`${b.batchNo}（${trimQty(b.currentQty)}）`"
                       :value="b.batchNo" />
          </el-select>
        </el-form-item>
        <el-form-item label="账面数量">
          <el-input :model-value="trimQty(bookQty)" disabled />
        </el-form-item>
        <el-form-item label="实盘数量" prop="actualQty">
          <el-input-number v-model="form.actualQty" :min="0" :precision="6" :step="1" style="width: 100%" />
        </el-form-item>
        <el-form-item label="差异预览">
          <span :style="{ fontWeight: 700, color: diffQty < 0 ? '#b91c1c' : diffQty > 0 ? '#15803d' : '' }">
            {{ diffQty > 0 ? '+' : '' }}{{ trimQty(diffQty) }} {{ selectedGoods?.mainUnit }}
          </span>
        </el-form-item>
        <el-form-item label="差异原因" prop="reason">
          <el-input v-model="form.reason" type="textarea" :rows="2" maxlength="200" show-word-limit
                    placeholder="必填，1-200 字" />
        </el-form-item>
      </el-form>
      <template #footer>
        <el-button @click="dialogVisible = false">取消</el-button>
        <el-button type="primary" :loading="saving" @click="save">提交盘点</el-button>
      </template>
    </el-dialog>
  </div>
</template>

<script setup>
import { computed, onMounted, reactive, ref, watch } from 'vue'
import { ElMessage } from 'element-plus'
import { api } from '../api/http'
import { useSyncStore } from '../stores/sync'
import { trimQty } from '../utils/format'

const sync = useSyncStore()
const rows = ref([])
const total = ref(0)
const page = ref(1)
const size = 10
const loading = ref(false)
const dialogVisible = ref(false)
const saving = ref(false)
const formRef = ref()
const goodsOptions = ref([])
const stockRows = ref([])
const batchRows = ref([])
const detailTotals = ref({})

const form = reactive({
  scopeType: 'GOODS',
  goodsId: null,
  location: '',
  batchNo: '',
  actualQty: 0,
  reason: ''
})

const selectedGoods = computed(() => goodsOptions.value.find((g) => g.id === form.goodsId))
const bookQty = computed(() => {
  if (form.scopeType === 'LOCATION') {
    const row = stockRows.value.find((s) => s.location === form.location)
    return Number(row?.qty || 0)
  }
  if (form.scopeType === 'BATCH') {
    const row = batchRows.value.filter((b) => b.batchNo === form.batchNo)
    return row.reduce((sum, item) => sum + Number(item.currentQty || 0), 0)
  }
  return Number(detailTotals.value.stockQty || 0)
})
const diffQty = computed(() => Number((Number(form.actualQty || 0) - bookQty.value).toFixed(6)))

const rules = {
  goodsId: [{ required: true, message: '请选择货物', trigger: 'change' }],
  location: [{ required: true, message: '请选择库位', trigger: 'change' }],
  batchNo: [{ required: true, message: '请选择批次', trigger: 'change' }],
  reason: [{ required: true, message: '请填写差异原因（1-200 字）', trigger: 'blur' }]
}

async function reload() {
  loading.value = true
  try {
    const data = await api.get('/stocktakes', { page: page.value, size }, { skipBaseVersion: true })
    rows.value = data.records || []
    total.value = Number(data.total || 0)
  } finally {
    loading.value = false
  }
}

function onPage(value) {
  page.value = value
  reload()
}

async function loadGoods() {
  const data = await api.get('/goods', { page: 1, size: 100 }, { skipBaseVersion: true })
  goodsOptions.value = data.records || []
}

function openDialog() {
  Object.assign(form, { scopeType: 'GOODS', goodsId: null, location: '', batchNo: '', actualQty: 0, reason: '' })
  stockRows.value = []
  batchRows.value = []
  detailTotals.value = {}
  dialogVisible.value = true
}

function onScopeChange() {
  form.location = ''
  form.batchNo = ''
}

async function onGoodsChange() {
  stockRows.value = []
  batchRows.value = []
  detailTotals.value = {}
  if (!form.goodsId) return
  const detail = await api.get(`/goods/${form.goodsId}`, null, { skipBaseVersion: true })
  stockRows.value = (detail.stockRows || []).filter((s) => Number(s.qty) > 0)
  batchRows.value = (detail.batches || []).filter((b) => Number(b.currentQty) > 0)
  detailTotals.value = detail.totals || {}
}

function updateBook() {
  form.actualQty = bookQty.value
}

async function save() {
  await formRef.value?.validate().catch(() => Promise.reject())
  saving.value = true
  try {
    const payload = {
      scopeType: form.scopeType,
      goodsId: form.goodsId,
      location: form.scopeType === 'BATCH' ? undefined : form.location,
      batchNo: form.scopeType === 'BATCH' ? form.batchNo : undefined,
      actualQty: form.actualQty,
      reason: form.reason
    }
    const result = await api.post('/stocktakes', payload)
    ElMessage.success(`盘点完成，差异 ${trimQty(result.diffQty)}`)
    dialogVisible.value = false
    reload()
  } finally {
    saving.value = false
  }
}

onMounted(async () => {
  await Promise.all([reload(), loadGoods()])
})

watch(() => sync.revision, reload)
</script>
