<template>
  <div class="page">
    <div class="page-head">
      <div>
        <h2 class="page-title">系统设置</h2>
        <div class="page-sub">临期阈值、系统名称与同步频率</div>
      </div>
      <el-button type="primary" :loading="saving" @click="save">保存设置</el-button>
    </div>

    <div class="card" style="max-width: 640px" v-loading="loading">
      <el-form label-width="130px">
        <el-form-item label="系统名称">
          <el-input v-model="form.system_name" maxlength="100" />
        </el-form-item>
        <el-form-item label="临期阈值（天）">
          <el-input-number v-model="form.expiring_days" :min="0" :max="3650" />
          <div class="form-tip">剩余天数 ≤ 阈值且 > 0 的批次标记为临期；0-3650 天。</div>
        </el-form-item>
        <el-form-item label="同步轮询（秒）">
          <el-input-number v-model="form.sync_poll_seconds" :min="1" :max="60" />
          <div class="form-tip">客户端同步版本轮询间隔，默认 3 秒。</div>
        </el-form-item>
      </el-form>
      <el-alert type="info" :closable="false" show-icon>
        修改设置会写入操作日志并递增全局同步版本，所有在线设备将在下一次轮询后刷新。
      </el-alert>
    </div>
  </div>
</template>

<script setup>
import { onMounted, reactive, ref } from 'vue'
import { ElMessage } from 'element-plus'
import { api } from '../api/http'

const loading = ref(false)
const saving = ref(false)
const form = reactive({ system_name: '', expiring_days: 30, sync_poll_seconds: 3 })

async function load() {
  loading.value = true
  try {
    const data = await api.get('/settings', null, { skipBaseVersion: true })
    form.system_name = data.system_name
    form.expiring_days = Number(data.expiring_days)
    form.sync_poll_seconds = Number(data.sync_poll_seconds)
  } finally {
    loading.value = false
  }
}

async function save() {
  saving.value = true
  try {
    await api.patch('/settings', {
      system_name: form.system_name,
      expiring_days: String(form.expiring_days),
      sync_poll_seconds: String(form.sync_poll_seconds)
    })
    ElMessage.success('设置已保存')
    load()
  } finally {
    saving.value = false
  }
}

onMounted(load)
</script>
