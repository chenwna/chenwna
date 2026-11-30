<template>
  <div class="page">
    <div class="page-head">
      <div>
        <h2 class="page-title">入库管理</h2>
        <div class="page-sub">期初建账与采购入库 · 自动生成批次与库存流水</div>
      </div>
      <el-button type="primary" @click="openDialog">
        <el-icon><Plus /></el-icon>&nbsp;新增入库
      </el-button>
    </div>

    <div class="card">
      <div class="toolbar">
        <span class="muted" style="font-size: 12px">共 {{ total }} 条入库单</span>
        <div class="spacer"></div>
        <el-button :loading="loading" @click="reload">刷新</el-button>
      </div>
      <div class="table-wrap">
        <el-table :data="rows" v-loading="loading" size="small">
          <el-table-column prop="orderNo" label="入库单号" min-width="190" class-name="mono" />
          <el-table-column prop="goodsName" label="货物" min-width="140" show-overflow-tooltip />
          <el-table-column label="数量" width="150">
            <template #default="{ row }">{{ trimQty(row.qty) }} {{ row.mainUnit }}</template>
          </el-table-column>
          <el-table-column prop="location" label="库位" width="90" />
          <el-table-column prop="batchNo" label="批次号" min-width="130" />
          <el-table-column prop="productionDate" label="生产日期" width="110" />
          <el-table-column prop="expiryDate" label="到期日期" width="110" />
          <el-table-column label="单价" width="110" align="right">
            <template #default="{ row }">¥ {{ money(row.unitPrice) }}</template>
          </el-table-column>
          <el-table-column prop="supplier" label="供应商" min-width="120" show-overflow-tooltip />
          <el-table-column prop="operatorName" label="入库人" width="110" />
          <el-table-column prop="createdAt" label="入库时间" width="165" />
        </el-table>
      </div>
      <div style="display: flex; justify-content: flex-end; margin-top: 12px">
        <el-pagination background layout="total, prev, pager, next" :total="total"
                       :current-page="page" :page-size="size" @current-change="onPage" />
      </div>
    </div>

    <el-dialog v-model="dialogVisible" title="新增入库" width="680px">
      <el-form ref="formRef" :model="form" :rules="rules" label-width="96px">
        <el-row :gutter="16">
          <el-col :xs="24" :sm="16">
            <el-form-item label="货物" prop="goodsId">
              <el-select v-model="form.goodsId" filterable placeholder="选择货物" style="width: 100%" @change="onGoodsChange">
                <el-option v-for="g in goodsOptions" :key="g.id" :label="`${g.sku} · ${g.name}`" :value="g.id" />
              </el-select>
            </el-form-item>
          </el-col>
          <el-col :xs="24" :sm="8">
            <el-form-item label="当前库存">
              <div class="qty" style="line-height: 32px">{{ selectedGoods?.displayQty || '-' }}</div>
            </el-form-item>
          </el-col>
          <el-col :xs="24" :sm="12">
            <el-form-item label="入库数量" prop="qty">
              <el-input-number v-model="form.qty" :min="0.000001" :precision="6" :step="1" style="width: 100%" />
            </el-form-item>
          </el-col>
          <el-col :xs="24" :sm="12">
            <el-form-item label="主单位">
              <el-input :model-value="selectedGoods?.mainUnit || ''" disabled />
            </el-form-item>
          </el-col>
          <el-col :xs="24" :sm="12">
            <el-form-item label="供应商" prop="supplier">
              <el-input v-model="form.supplier" maxlength="100" />
            </el-form-item>
          </el-col>
          <el-col :xs="24" :sm="12">
            <el-form-item label="存放位置" prop="location">
              <el-input v-model="form.location" maxlength="100" placeholder="例如 A-01" />
            </el-form-item>
          </el-col>
          <el-col :xs="24" :sm="12">
            <el-form-item label="生产日期" prop="productionDate">
              <el-date-picker v-model="form.productionDate" type="date" value-format="YYYY-MM-DD"
                              style="width: 100%" />
            </el-form-item>
          </el-col>
          <el-col :xs="24" :sm="12">
            <el-form-item label="到期日期" prop="expiryDate">
              <el-date-picker v-model="form.expiryDate" type="date" value-format="YYYY-MM-DD"
                              style="width: 100%" />
            </el-form-item>
          </el-col>
          <el-col :xs="24" :sm="12">
            <el-form-item label="批次号" prop="batchNo">
              <el-input v-model="form.batchNo" maxlength="64" placeholder="例如 P20260110" />
            </el-form-item>
          </el-col>
          <el-col :xs="24" :sm="12">
            <el-form-item label="单价">
              <el-input-number v-model="form.unitPrice" :min="0" :precision="2" style="width: 100%" />
            </el-form-item>
          </el-col>
          <el-col :span="24">
            <el-form-item label="入库原因">
              <el-input v-model="form.reason" type="textarea" :rows="2" maxlength="500" placeholder="期初建账 / 采购入库 / 退货入库" />
            </el-form-item>
          </el-col>
        </el-row>
        <el-alert type="info" :closable="false" show-icon>
          到期日期必须晚于生产日期；距离到期日不超过 30 天的批次会自动标记临期并提醒管理员。
        </el-alert>
      </el-form>
      <template #footer>
        <el-button @click="dialogVisible = false">取消</el-button>
        <el-button type="primary" :loading="saving" @click="save">确认入库</el-button>
      </template>
    </el-dialog>
  </div>
</template>

<script setup>
import { computed, onMounted, reactive, ref, watch } from 'vue'
import { ElMessage } from 'element-plus'
import { api } from '../api/http'
import { useSyncStore } from '../stores/sync'
import { money, trimQty } from '../utils/format'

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

const form = reactive({
  goodsId: null,
  supplier: '',
  qty: 1,
  location: '',
  productionDate: '',
  expiryDate: '',
  batchNo: '',
  unitPrice: 0,
  reason: ''
})

const rules = {
  goodsId: [{ required: true, message: '请选择货物', trigger: 'change' }],
  qty: [{ required: true, message: '请输入入库数量', trigger: 'blur' }],
  supplier: [{ required: true, message: '请输入供应商', trigger: 'blur' }],
  location: [{ required: true, message: '请输入存放位置', trigger: 'blur' }],
  productionDate: [{ required: true, message: '请选择生产日期', trigger: 'change' }],
  expiryDate: [{ required: true, message: '请选择到期日期', trigger: 'change' }],
  batchNo: [{ required: true, message: '请输入批次号', trigger: 'blur' }]
}

const selectedGoods = computed(() => goodsOptions.value.find((g) => g.id === form.goodsId))

async function reload() {
  loading.value = true
  try {
    const data = await api.get('/inbound-orders', { page: page.value, size }, { skipBaseVersion: true })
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
  Object.assign(form, {
    goodsId: null,
    supplier: '',
    qty: 1,
    location: '',
    productionDate: '',
    expiryDate: '',
    batchNo: '',
    unitPrice: 0,
    reason: ''
  })
  dialogVisible.value = true
}

function onGoodsChange() {
  const goods = selectedGoods.value
  if (!goods) return
  form.supplier = goods.supplier
  form.location = goods.location
  form.unitPrice = Number(goods.unitPrice)
}

async function save() {
  await formRef.value?.validate().catch(() => Promise.reject())
  if (form.expiryDate <= form.productionDate) {
    ElMessage.error('到期日期必须晚于生产日期')
    return
  }
  saving.value = true
  try {
    await api.post('/inbound-orders', { ...form })
    ElMessage.success('入库成功')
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
