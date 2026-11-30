<template>
  <div class="page">
    <div class="page-head">
      <div>
        <h2 class="page-title">部门管理</h2>
        <div class="page-sub">货物归属、领用部门与报表统计维度</div>
      </div>
      <el-button type="primary" @click="openCreate">
        <el-icon><Plus /></el-icon>&nbsp;新增部门
      </el-button>
    </div>

    <div class="card">
      <div class="table-wrap">
        <el-table :data="rows" v-loading="loading" size="default">
          <el-table-column prop="id" label="ID" width="120" class-name="mono" />
          <el-table-column prop="name" label="部门名称" min-width="180" />
          <el-table-column label="状态" width="110">
            <template #default="{ row }">
              <el-tag :type="row.status === 'ACTIVE' ? 'success' : 'info'">
                {{ row.status === 'ACTIVE' ? '启用' : '停用' }}
              </el-tag>
            </template>
          </el-table-column>
          <el-table-column prop="createdAt" label="创建时间" width="180" />
          <el-table-column prop="updatedAt" label="更新时间" width="180" />
          <el-table-column label="操作" width="150" fixed="right">
            <template #default="{ row }">
              <el-button link type="primary" @click="openEdit(row)">编辑</el-button>
              <el-button link type="danger" @click="remove(row)">删除</el-button>
            </template>
          </el-table-column>
        </el-table>
      </div>
    </div>

    <el-dialog v-model="dialogVisible" :title="editing ? '编辑部门' : '新增部门'" width="440px">
      <el-form :model="form" label-width="90px">
        <el-form-item label="部门名称" required>
          <el-input v-model="form.name" maxlength="50" placeholder="2-50 个字符" />
        </el-form-item>
        <el-form-item label="状态">
          <el-select v-model="form.status" style="width: 100%">
            <el-option label="启用" value="ACTIVE" />
            <el-option label="停用" value="DISABLED" />
          </el-select>
        </el-form-item>
      </el-form>
      <template #footer>
        <el-button @click="dialogVisible = false">取消</el-button>
        <el-button type="primary" :loading="saving" @click="save">保存</el-button>
      </template>
    </el-dialog>
  </div>
</template>

<script setup>
import { onMounted, reactive, ref, watch } from 'vue'
import { ElMessage, ElMessageBox } from 'element-plus'
import { api } from '../api/http'
import { useSyncStore } from '../stores/sync'

const sync = useSyncStore()
const rows = ref([])
const loading = ref(false)
const dialogVisible = ref(false)
const editing = ref(false)
const saving = ref(false)
const currentId = ref(null)
const form = reactive({ name: '', status: 'ACTIVE' })

async function reload() {
  loading.value = true
  try {
    rows.value = await api.get('/departments', { all: true }, { skipBaseVersion: true })
  } finally {
    loading.value = false
  }
}

function openCreate() {
  editing.value = false
  currentId.value = null
  form.name = ''
  form.status = 'ACTIVE'
  dialogVisible.value = true
}

function openEdit(row) {
  editing.value = true
  currentId.value = row.id
  form.name = row.name
  form.status = row.status
  dialogVisible.value = true
}

async function save() {
  if (!form.name || form.name.trim().length < 2) {
    ElMessage.error('部门名称至少 2 个字符')
    return
  }
  saving.value = true
  try {
    if (editing.value) {
      await api.patch(`/departments/${currentId.value}`, { ...form })
    } else {
      await api.post('/departments', { ...form })
    }
    ElMessage.success('保存成功')
    dialogVisible.value = false
    reload()
  } finally {
    saving.value = false
  }
}

async function remove(row) {
  try {
    await ElMessageBox.confirm(`确认删除部门「${row.name}」？被货物或用户引用的部门无法删除。`, '删除确认',
      { type: 'warning' })
  } catch (ignored) {
    return
  }
  await api.delete(`/departments/${row.id}`)
  ElMessage.success('已删除')
  reload()
}

onMounted(reload)
watch(() => sync.revision, reload)
</script>
