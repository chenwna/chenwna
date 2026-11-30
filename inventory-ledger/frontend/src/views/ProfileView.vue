<template>
  <div class="page">
    <div class="page-head">
      <div>
        <h2 class="page-title">个人中心</h2>
        <div class="page-sub">账号信息与密码修改</div>
      </div>
    </div>

    <div class="grid-2">
      <div class="card">
        <div class="section-title">账号信息</div>
        <el-descriptions :column="1" border>
          <el-descriptions-item label="用户名">{{ auth.user?.username }}</el-descriptions-item>
          <el-descriptions-item label="姓名">{{ auth.user?.displayName }}</el-descriptions-item>
          <el-descriptions-item label="角色">
            <el-tag :type="auth.isAdmin ? 'danger' : 'primary'">
              {{ auth.isAdmin ? '管理员' : '普通员工' }}
            </el-tag>
          </el-descriptions-item>
          <el-descriptions-item label="部门">{{ auth.user?.departmentName || '-' }}</el-descriptions-item>
          <el-descriptions-item label="同步版本">
            <span class="mono">{{ sync.version }}</span>
          </el-descriptions-item>
        </el-descriptions>
      </div>

      <div class="card">
        <div class="section-title">修改密码</div>
        <el-form ref="formRef" :model="form" :rules="rules" label-width="100px">
          <el-form-item label="原密码" prop="oldPassword">
            <el-input v-model="form.oldPassword" type="password" show-password />
          </el-form-item>
          <el-form-item label="新密码" prop="newPassword">
            <el-input v-model="form.newPassword" type="password" show-password placeholder="6-32 位" />
          </el-form-item>
          <el-form-item label="确认新密码" prop="confirmPassword">
            <el-input v-model="form.confirmPassword" type="password" show-password />
          </el-form-item>
          <el-form-item>
            <el-button type="primary" :loading="saving" @click="submit">保存新密码</el-button>
          </el-form-item>
        </el-form>
      </div>
    </div>
  </div>
</template>

<script setup>
import { reactive, ref } from 'vue'
import { ElMessage } from 'element-plus'
import { useAuthStore } from '../stores/auth'
import { useSyncStore } from '../stores/sync'

const auth = useAuthStore()
const sync = useSyncStore()
const formRef = ref()
const saving = ref(false)
const form = reactive({ oldPassword: '', newPassword: '', confirmPassword: '' })

const rules = {
  oldPassword: [{ required: true, message: '请输入原密码', trigger: 'blur' }],
  newPassword: [
    { required: true, message: '请输入新密码', trigger: 'blur' },
    { min: 6, max: 32, message: '新密码长度需为 6-32 位', trigger: 'blur' }
  ],
  confirmPassword: [
    { required: true, message: '请再次输入新密码', trigger: 'blur' },
    {
      validator: (rule, value, callback) => {
        if (value !== form.newPassword) callback(new Error('两次输入的新密码不一致'))
        else callback()
      },
      trigger: 'blur'
    }
  ]
}

async function submit() {
  await formRef.value?.validate().catch(() => Promise.reject())
  saving.value = true
  try {
    await auth.changePassword(form.oldPassword, form.newPassword)
    ElMessage.success('密码已修改')
    form.oldPassword = ''
    form.newPassword = ''
    form.confirmPassword = ''
  } finally {
    saving.value = false
  }
}
</script>

<style scoped>
.section-title {
  font-size: 14px;
  font-weight: 700;
  margin-bottom: 14px;
  padding-left: 8px;
  border-left: 3px solid var(--el-color-primary);
}
</style>
