<template>
  <div class="page">
    <div class="page-head">
      <div>
        <h2 class="page-title">{{ editing ? '编辑出库申请' : '新建出库申请' }}</h2>
        <div class="page-sub">支持主单位 + 最小单位双输入，提交时自动折算为主单位</div>
      </div>
      <div class="toolbar" style="margin: 0">
        <el-button @click="$router.push('/my-requests')">返回</el-button>
        <el-button :loading="saving" @click="save(false)">保存草稿</el-button>
        <el-button type="primary" :loading="saving" :disabled="!editable" @click="save(true)">保存并提交</el-button>
      </div>
    </div>

    <el-alert v-if="!editable" type="warning" :closable="false" show-icon style="margin-bottom: 14px">
      当前申请状态为「{{ REQUEST_STATUS[existing?.status]?.label || existing?.status }}」，仅草稿可编辑。请返回列表撤回后修改。
    </el-alert>

    <el-form ref="formRef" :model="form" :rules="rules" label-width="100px" v-loading="loading">
      <div class="card">
        <div class="section-title">选择货物</div>
        <el-form-item label="货物" prop="goodsId">
          <el-select v-model="form.goodsId" filterable placeholder="搜索并选择在库货物" style="width: 100%"
                     @change="onGoodsChange">
            <el-option v-for="g in goodsOptions" :key="g.id" :label="`${g.sku} · ${g.name}`" :value="g.id">
              <div style="display: flex; justify-content: space-between; gap: 12px">
                <span>{{ g.sku }} · {{ g.name }}</span>
                <span class="muted" style="font-size: 12px">可用 {{ g.availableDisplay }}</span>
              </div>
            </el-option>
          </el-select>
        </el-form-item>

        <div v-if="selectedGoods" class="goods-brief">
          <div>
            <div style="font-weight: 700">{{ selectedGoods.name }}</div>
            <div class="muted" style="font-size: 12px">
              {{ selectedGoods.departmentName }} · {{ selectedGoods.location }} · 单价 ¥{{ money(selectedGoods.unitPrice) }}
            </div>
          </div>
          <div style="text-align: right">
            <div class="qty">可用 {{ selectedGoods.availableDisplay }}</div>
            <div class="muted" style="font-size: 12px">库存 {{ selectedGoods.displayQty }}</div>
          </div>
        </div>

        <el-row :gutter="16" style="margin-top: 14px">
          <el-col :xs="24" :sm="12">
            <el-form-item :label="`主单位（${selectedGoods?.mainUnit || '箱'}）`">
              <el-input-number v-model="form.mainQty" :min="0" :precision="6" :step="1"
                               :disabled="!editable" style="width: 100%" />
            </el-form-item>
          </el-col>
          <el-col :xs="24" :sm="12">
            <el-form-item :label="`最小单位（${selectedGoods?.minUnit || '包'}）`">
              <el-input-number v-model="form.minQty" :min="0" :precision="6" :step="1"
                               :disabled="!editable || !selectedGoods?.minUnit" style="width: 100%" />
            </el-form-item>
          </el-col>
        </el-row>

        <div class="unit-preview">
          <div>
            折算主单位总数量：
            <span class="big">{{ trimQty(totalMain) }}</span>
            {{ selectedGoods?.mainUnit }}
          </div>
          <div style="margin-top: 4px">
            智能展示：<strong>{{ smartDisplay(totalMain, selectedGoods?.mainUnit, selectedGoods?.minUnit, selectedGoods?.conversionRate) }}</strong>
          </div>
          <div v-if="selectedGoods?.minUnit" class="muted" style="font-size: 12px; margin-top: 4px">
            1 {{ selectedGoods.mainUnit }} = {{ selectedGoods.conversionRate }} {{ selectedGoods.minUnit }}
          </div>
          <div v-if="exceedsStock" style="color: #b45309; font-size: 12px; margin-top: 6px">
            申请数量超过当前可用库存，提交将失败。
          </div>
        </div>
      </div>

      <div class="card">
        <div class="section-title">领用信息</div>
        <el-row :gutter="16">
          <el-col :xs="24" :sm="12">
            <el-form-item label="领用部门" prop="departmentId">
              <el-select v-model="form.departmentId" placeholder="选择部门" style="width: 100%" :disabled="!editable">
                <el-option v-for="d in departments" :key="d.id" :label="d.name" :value="d.id"
                           :disabled="d.status !== 'ACTIVE'" />
              </el-select>
            </el-form-item>
          </el-col>
          <el-col :xs="24" :sm="12">
            <el-form-item label="领用人">
              <el-input :model-value="auth.user?.displayName" disabled />
            </el-form-item>
          </el-col>
          <el-col :span="24">
            <el-form-item label="出库原因" prop="reason">
              <el-input v-model="form.reason" type="textarea" :rows="3" maxlength="500" show-word-limit
                        placeholder="请说明领用用途" :disabled="!editable" />
            </el-form-item>
          </el-col>
        </el-row>
      </div>
    </el-form>
  </div>
</template>

<script setup>
import { computed, onMounted, reactive, ref } from 'vue'
import { useRoute, useRouter } from 'vue-router'
import { ElMessage } from 'element-plus'
import { api } from '../api/http'
import { useAuthStore } from '../stores/auth'
import { REQUEST_STATUS, money, smartDisplay, trimQty } from '../utils/format'

const route = useRoute()
const router = useRouter()
const auth = useAuthStore()
const formRef = ref()
const loading = ref(false)
const saving = ref(false)
const departments = ref([])
const goodsOptions = ref([])
const existing = ref(null)
const editing = ref(!!route.params.id)

const form = reactive({
  goodsId: null,
  mainQty: 0,
  minQty: 0,
  departmentId: auth.user?.departmentId || null,
  reason: ''
})

const rules = {
  goodsId: [{ required: true, message: '请选择货物', trigger: 'change' }],
  departmentId: [{ required: true, message: '请选择领用部门', trigger: 'change' }],
  reason: [{ required: true, message: '请填写出库原因', trigger: 'blur' }]
}

const selectedGoods = computed(() => goodsOptions.value.find((g) => g.id === form.goodsId))
const totalMain = computed(() => {
  const rate = Number(selectedGoods.value?.conversionRate) || 1
  return Number((Number(form.mainQty || 0) + Number(form.minQty || 0) / rate).toFixed(6))
})
const exceedsStock = computed(() => {
  if (!selectedGoods.value) return false
  return totalMain.value > Number(selectedGoods.value.availableQty || 0) + 1e-9
})
const editable = computed(() => !editing.value || existing.value?.status === 'DRAFT')

async function loadBase() {
  const [dept, goods] = await Promise.all([
    api.get('/departments', null, { skipBaseVersion: true }),
    api.get('/goods', { status: 'IN_STOCK', page: 1, size: 100 }, { skipBaseVersion: true })
  ])
  departments.value = dept || []
  goodsOptions.value = goods.records || []
}

async function loadExisting() {
  loading.value = true
  try {
    const data = await api.get(`/outbound-requests/${route.params.id}`, null, { skipBaseVersion: true })
    existing.value = data
    Object.assign(form, {
      goodsId: data.goodsId,
      mainQty: Number(data.mainQty || 0),
      minQty: Number(data.minQty || 0),
      departmentId: data.departmentId,
      reason: data.reason || ''
    })
  } finally {
    loading.value = false
  }
}

function onGoodsChange() {
  form.mainQty = 0
  form.minQty = 0
}

async function save(submitAfter) {
  if (!editable.value) {
    ElMessage.warning('当前状态不可修改')
    return
  }
  await formRef.value?.validate().catch(() => Promise.reject())
  if (totalMain.value <= 0) {
    ElMessage.error('出库数量必须大于 0')
    return
  }
  saving.value = true
  try {
    const payload = {
      goodsId: form.goodsId,
      mainQty: form.mainQty,
      minQty: form.minQty,
      departmentId: form.departmentId,
      reason: form.reason,
      version: editing.value ? existing.value?.version : undefined
    }
    let requestId = route.params.id
    if (editing.value) {
      await api.patch(`/outbound-requests/${requestId}`, payload)
    } else {
      const created = await api.post('/outbound-requests', payload)
      requestId = created.id
    }
    if (submitAfter) {
      await api.post(`/outbound-requests/${requestId}/submit`)
      ElMessage.success('已提交审核')
    } else {
      ElMessage.success('草稿已保存')
    }
    router.push('/my-requests')
  } finally {
    saving.value = false
  }
}

onMounted(async () => {
  await loadBase()
  if (editing.value) {
    await loadExisting()
  }
})
</script>

<style scoped>
.section-title {
  font-size: 14px;
  font-weight: 700;
  margin-bottom: 14px;
  padding-left: 8px;
  border-left: 3px solid var(--el-color-primary);
}

.goods-brief {
  display: flex;
  justify-content: space-between;
  align-items: center;
  gap: 12px;
  background: #f8fafc;
  border: 1px solid var(--line);
  border-radius: 10px;
  padding: 12px 14px;
}
</style>
