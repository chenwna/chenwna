<template>
  <div class="page">
    <div class="page-head">
      <div>
        <h2 class="page-title">用户管理</h2>
        <div class="page-sub">管理员 / 普通员工账号与部门归属</div>
      </div>
      <el-button type="primary" @click="openCreate">
        <el-icon><Plus /></el-icon>&nbsp;新增用户
      </el-button>
    </div>

    <div class="card">
      <div class="toolbar">
        <el-input v-model="keyword" placeholder="搜索用户名 / 姓名" clearable style="width: 220px"
                  @keyup.enter="search" @clear="search" />
        <el-select v-model="role" placeholder="全部角色" clearable style="width: 130px" @change="search">
          <el-option label="管理员" value="ADMIN" />
          <el-option label="普通员工" value="STAFF" />
        </el-select>
        <el-button type="primary" plain @click="search">查询</el-button>
      </div>

      <div class="table-wrap">
        <el-table :data="rows" v-loading="loading" size="default">
          <el-table-column prop="username" label="用户名" width="140" class-name="mono" />
          <el-table-column prop="displayName" label="姓名" min-width="130" />
          <el-table-column label="角色" width="110">
            <template #default="{ row }">
              <el-tag :type="row.role === 'ADMIN' ? 'danger' : 'primary'" effect="light">
                {{ row.role === 'ADMIN' ? '管理员' : '普通员工' }}
              </el-tag>
            </template>
          </el-table-column>
          <el-table-column prop="departmentName" label="部门" width="120" />
          <el-table-column label="状态" width="100">
            <template #default="{ row }">
              <el-tag :type="row.status === 'ACTIVE' ? 'success' : 'info'">
                {{ row.status === 'ACTIVE' ? '启用' : '停用' }}
              </el-tag>
            </template>
          </el-table-column>
          <el-table-column label="首次登录改密" width="130">
            <template #default="{ row }">{{ row.mustChangePassword ? '是' : '否' }}</template>
          </el-table-column>
          <el-table-column prop="createdAt" label="创建时间" width="180" />
          <el-table-column label="操作" width="200" fixed="right">
            <template #default="{ row }">
              <el-button link type="primary" @click="openEdit(row)">编辑</el-button>
              <el-button link type="warning" @click="resetPassword(row)">重置密码</el-button>
            </template>
          </el-table-column>
        </el-table>
      </div>
      <div style="display: flex; justify-content: flex-end; margin-top: 12px">
        <el-pagination background layout="total, prev, pager, next" :total="total"
                       :current-page="page" :page-size="size" @current-change="onPage" />
      </div>
    </div>

    <el-dialog v-model="dialogVisible" :title="editing ? '编辑用户' : '新增用户'" width="480px">
      <el-form :model="form" label-width="96px">
        <el-form-item label="用户名" required>
          <el-input v-model="form.username" :disabled="editing" maxlength="30" placeholder="3-30 位字母/数字/下划线" />
        </el-form-item>
        <el-form-item label="姓名">
          <el-input v-model="form.displayName" maxlength="100" />
        </el-form-item>
        <el-form-item label="角色" required>
          <el-select v-model="form.role" style="width: 100%">
            <el-option label="管理员" value="ADMIN" />
            <el-option label="普通员工" value="STAFF" />
          </el-select>
        </el-form-item>
        <el-form-item label="部门">
          <el-select v-model="form.departmentId" placeholder="选择部门" clearable style="width: 100%">
            <el-option v-for="d in departments" :key="d.id" :label="d.name" :value="d.id" />
          </el-select>
        </el-form-item>
        <el-form-item v-if="!editing" label="初始密码">
          <el-input v-model="form.password" placeholder="默认 123456" show-password />
        </el-form-item>
        <el-form-item v-if="editing" label="状态">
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
import { onMounted, reactive, ref } from 'vue'
import { ElMessage, ElMessageBox } from 'element-plus'
import { api } from '../api/http'

const rows = ref([])
const total = ref(0)
const page = ref(1)
const size = 10
const keyword = ref('')
const role = ref('')
const loading = ref(false)
const dialogVisible = ref(false)
const editing = ref(false)
const saving = ref(false)
const currentId = ref(null)
const departments = ref([])

const form = reactive({
  username: '',
  displayName: '',
  role: 'STAFF',
  departmentId: null,
  password: '',
  status: 'ACTIVE'
})

async function reload() {
  loading.value = true
  try {
    const data = await api.get('/users', {
      keyword: keyword.value || undefined,
      role: role.value || undefined,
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

async function loadDepartments() {
  departments.value = await api.get('/departments', { all: true }, { skipBaseVersion: true })
}

function openCreate() {
  editing.value = false
  currentId.value = null
  Object.assign(form, { username: '', displayName: '', role: 'STAFF', departmentId: null, password: '', status: 'ACTIVE' })
  dialogVisible.value = true
}

function openEdit(row) {
  editing.value = true
  currentId.value = row.id
  Object.assign(form, {
    username: row.username,
    displayName: row.displayName,
    role: row.role,
    departmentId: row.departmentId,
    password: '',
    status: row.status
  })
  dialogVisible.value = true
}

async function save() {
  saving.value = true
  try {
    if (editing.value) {
      await api.patch(`/users/${currentId.value}`, {
        displayName: form.displayName,
        role: form.role,
        departmentId: form.departmentId,
        status: form.status
      })
    } else {
      await api.post('/users', {
        username: form.username,
        displayName: form.displayName,
        role: form.role,
        departmentId: form.departmentId,
        password: form.password || undefined
      })
    }
    ElMessage.success('保存成功')
    dialogVisible.value = false
    reload()
  } finally {
    saving.value = false
  }
}

async function resetPassword(row) {
  try {
    await ElMessageBox.confirm(
      `确认将用户「${row.username}」密码重置为 123456？用户下次登录需修改密码。`,
      '重置密码',
      { type: 'warning' }
    )
  } catch (ignored) {
    return
  }
  await api.post(`/users/${row.id}/reset-password`)
  ElMessage.success('密码已重置为 123456')
  reload()
}

onMounted(async () => {
  await Promise.all([reload(), loadDepartments()])
})
</script>
