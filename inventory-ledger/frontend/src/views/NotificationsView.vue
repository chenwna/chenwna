<template>
  <div class="page">
    <div class="page-head">
      <div>
        <h2 class="page-title">通知中心</h2>
        <div class="page-sub">审核结果、库存不足、临期与盘点差异提醒</div>
      </div>
      <div class="toolbar" style="margin: 0">
        <el-switch v-model="unreadOnly" active-text="只看未读" @change="search" />
        <el-button @click="readAll" :disabled="notify.unread === 0">全部已读</el-button>
      </div>
    </div>

    <div class="card">
      <div v-if="!rows.length && !loading" class="empty">暂无通知</div>
      <div v-for="item in rows" :key="item.id" class="notice-item" :class="{ unread: !item.readAt }"
           @click="open(item)">
        <div class="notice-title">
          <el-tag size="small" effect="plain">{{ notify.typeLabel(item.type) }}</el-tag>
          <span>{{ item.title }}</span>
          <span v-if="!item.readAt" style="width: 7px; height: 7px; border-radius: 50%; background: #ef4444"></span>
        </div>
        <div style="font-size: 13px; color: #475569; margin-top: 6px">{{ item.content }}</div>
        <div class="notice-time">{{ item.createdAt }}</div>
      </div>
      <div style="display: flex; justify-content: flex-end; margin-top: 12px">
        <el-pagination background layout="total, prev, pager, next" :total="total"
                       :current-page="page" :page-size="size" @current-change="onPage" />
      </div>
    </div>
  </div>
</template>

<script setup>
import { onMounted, ref } from 'vue'
import { useRouter } from 'vue-router'
import { api } from '../api/http'
import { useAuthStore } from '../stores/auth'
import { useNotifyStore } from '../stores/notify'
import { useSyncStore } from '../stores/sync'

const router = useRouter()
const auth = useAuthStore()
const notify = useNotifyStore()
const sync = useSyncStore()
const rows = ref([])
const total = ref(0)
const page = ref(1)
const size = 20
const unreadOnly = ref(false)
const loading = ref(false)

async function reload() {
  loading.value = true
  try {
    const data = await api.get('/notifications', {
      unreadOnly: unreadOnly.value || undefined,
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

async function open(item) {
  if (!item.readAt) {
    await api.patch(`/notifications/${item.id}/read`, {}, { skipBaseVersion: true })
    item.readAt = new Date().toISOString()
    notify.fetchUnread()
  }
  if (item.bizType === 'OUTBOUND') {
    router.push(auth.isAdmin ? '/outbound' : '/my-requests')
  }
}

async function readAll() {
  await api.post('/notifications/read-all', {}, { skipBaseVersion: true })
  notify.fetchUnread()
  reload()
}

onMounted(reload)
</script>
