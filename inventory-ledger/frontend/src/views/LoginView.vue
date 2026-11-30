<template>
  <div class="login-page">
    <div class="login-card">
      <div style="display: flex; align-items: center; gap: 10px; margin-bottom: 18px">
        <div style="
          width: 40px; height: 40px; border-radius: 12px;
          background: linear-gradient(135deg, #0f766e, #14b8a6);
          display: grid; place-items: center; color: #fff; font-weight: 800;
        ">仓</div>
        <div>
          <h1 class="login-title" style="margin: 0">库存管理台账</h1>
          <div class="login-sub" style="margin: 2px 0 0">多端同步 · 批次追溯 · 审批留痕</div>
        </div>
      </div>

      <div class="demo-accounts">
        <button class="demo-btn" type="button" @click="fill('admin')">
          <strong>管理员 admin</strong>
          <span>全部功能 / 审核 / 报表</span>
        </button>
        <button class="demo-btn" type="button" @click="fill('staff')">
          <strong>员工 staff</strong>
          <span>出库申请 / 通知 / 个人中心</span>
        </button>
      </div>

      <el-form ref="formRef" :model="form" :rules="rules" label-position="top" @submit.prevent="submit">
        <el-form-item label="用户名" prop="username">
          <el-input v-model="form.username" size="large" placeholder="请输入用户名" autocomplete="username">
            <template #prefix><el-icon><User /></el-icon></template>
          </el-input>
        </el-form-item>
        <el-form-item label="密码" prop="password">
          <el-input v-model="form.password" size="large" type="password" show-password
                    placeholder="请输入密码" autocomplete="current-password" @keyup.enter="submit">
            <template #prefix><el-icon><Lock /></el-icon></template>
          </el-input>
        </el-form-item>
        <el-button type="primary" size="large" style="width: 100%" :loading="loading" @click="submit">
          登 录
        </el-button>
      </el-form>
      <div class="form-tip" style="margin-top: 14px; text-align: center">
        演示账号初始密码 123456；连续失败 5 次将锁定 15 分钟
      </div>
    </div>
  </div>
</template>

<script setup>
import { reactive, ref } from 'vue'
import { useRoute, useRouter } from 'vue-router'
import { ElMessage } from 'element-plus'
import { useAuthStore } from '../stores/auth'

const auth = useAuthStore()
const router = useRouter()
const route = useRoute()
const formRef = ref()
const loading = ref(false)
const form = reactive({ username: '', password: '' })
const rules = {
  username: [{ required: true, message: '请输入用户名', trigger: 'blur' }],
  password: [{ required: true, message: '请输入密码', trigger: 'blur' }]
}

function fill(role) {
  form.username = role
  form.password = '123456'
}

function safeRedirect(target) {
  if (typeof target === 'string' && target.startsWith('/') && !target.startsWith('//')) {
    return target
  }
  return null
}

async function submit() {
  if (loading.value) return
  await formRef.value?.validate().catch(() => Promise.reject())
  loading.value = true
  try {
    const user = await auth.login(form.username.trim(), form.password)
    ElMessage.success(`欢迎回来，${user.displayName || user.username}`)
    const target = safeRedirect(route.query.redirect)
    await router.replace(target || auth.homePath)
  } catch (err) {
    // 错误提示已由请求层统一处理
  } finally {
    loading.value = false
  }
}
</script>
