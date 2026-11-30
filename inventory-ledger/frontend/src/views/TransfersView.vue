<template>
  <div class="page">
    <div class="page-head">
      <div>
        <h2 class="page-title">库存调拨</h2>
        <div class="page-sub">库位间转移，不改变货物总库存</div>
      </div>
      <el-button type="primary" @click="openDialog">
        <el-icon><Plus /></el-icon>&nbsp;新建调拨
      </el-button>
    </div>

    <div class="card">
      <div class="table-wrap">
        <el-table :data="rows" v-loading="loading" size="small">
          <el-table-column prop="orderNo" label="调拨单号" min-width="190" class-name="mono" />
          <el-table-column prop="goodsName" label="货物" min-width="140" show-overflow-tooltip />
          <el-table-column label="数量" width="140">
            <template #default="{ row }">{{ trimQty(row.qty) }}</template>
          </el-table-column>
          <el-table-column prop="fromLocation" label="原库位" width="100" />
          <el-table-column label="" width="40">→</el-table-column>
          <el-table-column prop="toLocation" label="目标库位" width="100" />
          <el-table-column prop="reason" label="原因" min-width="180" show-overflow-tooltip />
          <el-table-column prop="operatorName" label="调拨人" width="110" />
          <el-table-column prop="createdAt" label="时间" width="165" />
        </el-table>
      </div>
      <div style="display: flex; justify-content: flex-end; margin-top: 12px">
        <el-pagination background layout="total, prev, pager, next" :total="total"
                       :current-page="page" :page-size="size" @current-change="onPage" />
      </div>
    </div>

    <el-dialog v-model="dialogVisible" title="新建调拨" width="580px">
      <el-form ref="formRef" :model="form" :rules="rules" label-width="96px">
        <el-form-item label="货物" prop="goodsId">
          <el-select v-model="form.goodsId" filterable placeholder="选择货物" style="width: 100%" @change="onGoodsChange">
            <el-option v-for="g in goodsOptions" :key="g.id" :label="`${g.sku} · ${g.name}`" :value="g.id" />
          </el-select>
        </el-form-item>
        <el-form-item v-if="stockRows.length" label="库位库存">
          <div style="display: flex; gap: 8px; flex-wrap: wrap">
            <el-tag v-for="s in stockRows" :key="s.location" effect="plain">
              {{ s.location }}：{{ trimQty(s.qty) }} {{ selectedGoods?.mainUnit }}
            </el-tag>
          </div>
        </el-form-item>
        <el-form-item label="原库位" prop="fromLocation">
          <el-input v-model="form.fromLocation" maxlength="100" placeholder="例如 A-01" />
        </el-form-item>
        <el-form-item label="目标库位" prop="toLocation">
          <el-input v-model="form.toLocation" maxlength="100" placeholder="例如 B-02" />
        </el-form-item>
        <el-form-item label="调拨数量" prop="qty">
          <el-input-number v-model="form.qty" :min="0.000001" :precision="6" :step="1" style="width: 100%" />
        </el-form-item>
        <el-form-item label="调拨原因">
          <el-input v-model="form.reason" type="textarea" :rows="2" maxlength="500" />
        </el-form-item>
      </el-form>
      <template #footer>
        <el-button @click="dialogVisible = false">取消</el-button>
        <el-button type="primary" :loading="saving" @click="save">确认调拨</el-button>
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

const form = reactive({ goodsId: null, fromLocation: '', toLocation: '', qty: 1, reason: '' })
const selectedGoods = computed(() => goodsOptions.value.find((g) => g.id === form.goodsId))
const rules = {
  goodsId: [{ required: true, message: '请选择货物', trigger: 'change' }],
  fromLocation: [{ required: true, message: '请输入原库位', trigger: 'blur' }],
  toLocation: [{ required: true, message: '请输入目标库位', trigger: 'blur' }],
  qty: [{ required: true, message: '请输入调拨数量', trigger: 'blur' }]
}

async function reload() {
  loading.value = true
  try {
    const data = await api.get('/transfers', { page: page.value, size }, { skipBaseVersion: true })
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
  Object.assign(form, { goodsId: null, fromLocation: '', toLocation: '', qty: 1, reason: '' })
  stockRows.value = []
  dialogVisible.value = true
}

async function onGoodsChange() {
  stockRows.value = []
  if (!form.goodsId) return
  const detail = await api.get(`/goods/${form.goodsId}`, null, { skipBaseVersion: true })
  stockRows.value = (detail.stockRows || []).filter((s) => Number(s.qty) > 0)
  form.fromLocation = stockRows.value[0]?.location || selectedGoods.value?.location || ''
}

async function save() {
  await formRef.value?.validate().catch(() => Promise.reject())
  if (form.fromLocation === form.toLocation) {
    ElMessage.error('原库位与目标库位不能相同')
    return
  }
  saving.value = true
  try {
    await api.post('/transfers', { ...form })
    ElMessage.success('调拨成功')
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
