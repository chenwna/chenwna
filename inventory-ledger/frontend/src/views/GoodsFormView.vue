<template>
  <div class="page">
    <div class="page-head">
      <div>
        <h2 class="page-title">{{ editing ? '编辑货物' : '新增货物' }}</h2>
        <div class="page-sub">主单位与最小单位换算率将用于出入库折算与智能展示</div>
      </div>
      <div class="toolbar" style="margin: 0">
        <el-button @click="$router.back()">返回</el-button>
        <el-button type="primary" :loading="saving" @click="save">保存</el-button>
      </div>
    </div>

    <el-form ref="formRef" :model="form" :rules="rules" label-width="100px" v-loading="loading">
      <div class="card">
        <div class="section-title">基础信息</div>
        <el-row :gutter="18">
          <el-col :xs="24" :sm="12" :md="8">
            <el-form-item label="SKU" prop="sku">
              <el-input v-model="form.sku" maxlength="32" placeholder="2-32 位字母/数字/_-" />
            </el-form-item>
          </el-col>
          <el-col :xs="24" :sm="12" :md="8">
            <el-form-item label="条码" prop="barcode">
              <el-input v-model="form.barcode" maxlength="64" placeholder="可选，6-64 位" />
            </el-form-item>
          </el-col>
          <el-col :xs="24" :sm="12" :md="8">
            <el-form-item label="名称" prop="name">
              <el-input v-model="form.name" maxlength="100" placeholder="货物名称" />
            </el-form-item>
          </el-col>
          <el-col :xs="24" :sm="12" :md="8">
            <el-form-item label="归属部门" prop="departmentId">
              <el-select v-model="form.departmentId" placeholder="选择部门" style="width: 100%">
                <el-option v-for="d in departments" :key="d.id" :label="d.name" :value="d.id"
                           :disabled="d.status !== 'ACTIVE'" />
              </el-select>
            </el-form-item>
          </el-col>
          <el-col :xs="24" :sm="12" :md="8">
            <el-form-item label="规格">
              <el-input v-model="form.spec" maxlength="200" placeholder="例如 500张/包" />
            </el-form-item>
          </el-col>
          <el-col :xs="24" :sm="12" :md="8">
            <el-form-item label="存放位置" prop="location">
              <el-input v-model="form.location" maxlength="100" placeholder="例如 A-01" />
            </el-form-item>
          </el-col>
        </el-row>
      </div>

      <div class="card">
        <div class="section-title">单位与换算</div>
        <el-row :gutter="18">
          <el-col :xs="24" :sm="8">
            <el-form-item label="主单位" prop="mainUnit">
              <el-input v-model="form.mainUnit" maxlength="20" placeholder="箱 / 件 / 包" />
            </el-form-item>
          </el-col>
          <el-col :xs="24" :sm="8">
            <el-form-item label="最小单位">
              <el-input v-model="form.minUnit" maxlength="20" placeholder="可选，例如 包" />
            </el-form-item>
          </el-col>
          <el-col :xs="24" :sm="8">
            <el-form-item label="换算率" prop="conversionRate">
              <el-input-number v-model="form.conversionRate" :min="1" :max="999999" :disabled="!form.minUnit"
                               style="width: 100%" />
            </el-form-item>
          </el-col>
        </el-row>
        <div class="unit-preview">
          <template v-if="form.minUnit">
            <div>1 {{ form.mainUnit || '主单位' }} = {{ form.conversionRate }} {{ form.minUnit }}</div>
            <div class="big" style="margin-top: 6px">
              {{ smartDisplay(0.416667, form.mainUnit, form.minUnit, form.conversionRate) }}
              <span class="muted" style="font-size: 12px; font-weight: 400">← 0.416667 {{ form.mainUnit }}</span>
            </div>
            <div class="muted" style="font-size: 12px; margin-top: 4px">
              提交 0 {{ form.mainUnit }} + 10 {{ form.minUnit }} 时，内部按 6 位小数折算
            </div>
          </template>
          <template v-else>
            <div>未配置最小单位，换算率固定为 1，展示时直接使用主单位数量。</div>
          </template>
        </div>
      </div>

      <div class="card">
        <div class="section-title">价格与批次</div>
        <el-row :gutter="18">
          <el-col :xs="24" :sm="8">
            <el-form-item label="单价" prop="unitPrice">
              <el-input-number v-model="form.unitPrice" :min="0" :precision="2" :step="1" style="width: 100%" />
            </el-form-item>
          </el-col>
          <el-col :xs="24" :sm="8">
            <el-form-item label="供应商" prop="supplier">
              <el-input v-model="form.supplier" maxlength="100" placeholder="供应商名称" />
            </el-form-item>
          </el-col>
          <el-col :xs="24" :sm="8">
            <el-form-item label="入库日期" prop="inboundDate">
              <el-date-picker v-model="form.inboundDate" type="date" value-format="YYYY-MM-DD"
                              placeholder="选择日期" style="width: 100%" />
            </el-form-item>
          </el-col>
          <el-col :xs="24" :sm="8">
            <el-form-item label="保质期(天)" prop="shelfLifeDays">
              <el-input-number v-model="form.shelfLifeDays" :min="1" :max="36500" style="width: 100%" />
            </el-form-item>
          </el-col>
          <el-col :xs="24" :sm="8">
            <el-form-item label="状态">
              <el-select v-model="form.status" style="width: 100%">
                <el-option label="在库" value="IN_STOCK" />
                <el-option label="停用" value="DISABLED" />
                <el-option label="报废" value="SCRAPPED" />
              </el-select>
            </el-form-item>
          </el-col>
        </el-row>
      </div>

      <div class="card">
        <div class="section-title">货物图片</div>
        <div class="image-grid">
          <div v-for="(url, index) in images" :key="url + index" class="image-item">
            <el-image :src="url" fit="cover" style="width: 100%; height: 100%" />
            <button type="button" class="image-remove" @click="images.splice(index, 1)">×</button>
          </div>
          <el-upload
            v-if="images.length < 9"
            :show-file-list="false"
            :http-request="uploadImage"
            accept=".jpg,.jpeg,.png,.webp"
          >
            <div class="image-add">
              <el-icon size="22"><Plus /></el-icon>
              <div style="font-size: 12px; margin-top: 4px">上传图片</div>
            </div>
          </el-upload>
        </div>
        <div class="form-tip" style="margin-top: 8px">支持 jpg/jpeg/png/webp，单张 ≤ 5MB，最多 9 张；上传失败不影响主数据保存。</div>
      </div>
    </el-form>
  </div>
</template>

<script setup>
import { onMounted, reactive, ref } from 'vue'
import { useRoute, useRouter } from 'vue-router'
import { ElMessage, ElMessageBox } from 'element-plus'
import { api } from '../api/http'
import { smartDisplay } from '../utils/format'

const route = useRoute()
const router = useRouter()
const formRef = ref()
const loading = ref(false)
const saving = ref(false)
const departments = ref([])
const images = ref([])
const original = ref(null)
const editing = ref(false)

const form = reactive({
  sku: '',
  barcode: '',
  name: '',
  departmentId: null,
  spec: '',
  mainUnit: '',
  minUnit: '',
  conversionRate: 1,
  location: '',
  unitPrice: 0,
  supplier: '',
  inboundDate: '',
  shelfLifeDays: 365,
  status: 'IN_STOCK'
})

const rules = {
  sku: [
    { required: true, message: '请输入 SKU', trigger: 'blur' },
    { pattern: /^[A-Za-z0-9_-]{2,32}$/, message: 'SKU 需为 2-32 位字母、数字、下划线或连字符', trigger: 'blur' }
  ],
  barcode: [
    {
      validator: (rule, value, callback) => {
        if (!value || (value.length >= 6 && value.length <= 64)) callback()
        else callback(new Error('条码长度需为 6-64 位'))
      },
      trigger: 'blur'
    }
  ],
  name: [{ required: true, message: '请输入名称', trigger: 'blur' }],
  departmentId: [{ required: true, message: '请选择部门', trigger: 'change' }],
  mainUnit: [{ required: true, message: '请输入主单位', trigger: 'blur' }],
  location: [{ required: true, message: '请输入存放位置', trigger: 'blur' }],
  unitPrice: [{ required: true, message: '请输入单价', trigger: 'blur' }],
  supplier: [{ required: true, message: '请输入供应商', trigger: 'blur' }],
  inboundDate: [{ required: true, message: '请选择入库日期', trigger: 'change' }],
  shelfLifeDays: [{ required: true, message: '请输入保质期', trigger: 'blur' }]
}

async function loadDepartments() {
  departments.value = await api.get('/departments', { all: true }, { skipBaseVersion: true })
}

async function loadGoods(id) {
  loading.value = true
  try {
    const detail = await api.get(`/goods/${id}`, null, { skipBaseVersion: true })
    const goods = detail.goods
    original.value = goods
    editing.value = true
    Object.assign(form, {
      sku: goods.sku,
      barcode: goods.barcode || '',
      name: goods.name,
      departmentId: goods.departmentId,
      spec: goods.spec || '',
      mainUnit: goods.mainUnit,
      minUnit: goods.minUnit || '',
      conversionRate: goods.conversionRate || 1,
      location: goods.location,
      unitPrice: Number(goods.unitPrice),
      supplier: goods.supplier,
      inboundDate: goods.inboundDate,
      shelfLifeDays: goods.shelfLifeDays,
      status: goods.status
    })
    images.value = (detail.images || []).map((image) => image.url)
  } finally {
    loading.value = false
  }
}

async function uploadImage(options) {
  const file = options.file
  if (!file) return
  if (file.size > 5 * 1024 * 1024) {
    ElMessage.error('单张图片最大 5MB')
    options.onError?.(new Error('too large'))
    return
  }
  try {
    const data = await api.upload(file)
    images.value.push(data.url)
    ElMessage.success('图片上传成功')
    options.onSuccess?.(data)
  } catch (err) {
    options.onError?.(err)
  }
}

async function save() {
  await formRef.value?.validate().catch(() => Promise.reject())
  saving.value = true
  try {
    let confirmUnitChange = false
    if (editing.value && original.value
      && form.mainUnit !== original.value.mainUnit
      && Number(original.value.stockQty) > 0) {
      try {
        await ElMessageBox.confirm(
          '该货物已有库存，修改主单位需要确认换算关系。历史库存不会自动换算，后续出入库按新单位展示，是否继续？',
          '主单位变更确认',
          { type: 'warning' }
        )
        confirmUnitChange = true
      } catch (ignored) {
        saving.value = false
        return
      }
    }
    const payload = {
      ...form,
      minUnit: form.minUnit || null,
      conversionRate: form.minUnit ? form.conversionRate : 1,
      barcode: form.barcode || null,
      images: images.value,
      version: editing.value ? original.value.version : undefined,
      confirmUnitChange
    }
    if (editing.value) {
      await api.patch(`/goods/${route.params.id}`, payload)
    } else {
      await api.post('/goods', payload)
    }
    ElMessage.success('保存成功')
    router.push('/goods')
  } finally {
    saving.value = false
  }
}

onMounted(async () => {
  await loadDepartments()
  if (route.params.id) {
    await loadGoods(route.params.id)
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

.image-grid {
  display: flex;
  flex-wrap: wrap;
  gap: 10px;
}

.image-item {
  position: relative;
  width: 96px;
  height: 96px;
  border-radius: 10px;
  overflow: hidden;
  border: 1px solid var(--line);
}

.image-remove {
  position: absolute;
  top: 4px;
  right: 4px;
  width: 20px;
  height: 20px;
  border: none;
  border-radius: 50%;
  background: rgba(15, 23, 42, 0.7);
  color: #fff;
  cursor: pointer;
  line-height: 20px;
}

.image-add {
  width: 96px;
  height: 96px;
  border: 1px dashed #cbd5e1;
  border-radius: 10px;
  display: grid;
  place-items: center;
  color: var(--muted);
  background: #f8fafc;
}

.image-add:hover {
  border-color: var(--el-color-primary);
  color: var(--el-color-primary);
}
</style>
