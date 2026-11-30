<template>
  <div class="layout">
    <aside class="sidebar hide-mobile">
      <div class="brand">
        <div class="brand-mark">仓</div>
        <div>
          <div class="brand-name">库存台账</div>
          <div class="brand-sub">INVENTORY LEDGER</div>
        </div>
      </div>
      <el-scrollbar class="menu-scroll">
        <el-menu :default-active="activeMenu" class="side-menu" @select="go">
          <el-menu-item v-for="item in menu" :key="item.path" :index="item.path">
            <el-icon><component :is="item.icon" /></el-icon>
            <span>{{ item.label }}</span>
          </el-menu-item>
        </el-menu>
      </el-scrollbar>
      <div class="sidebar-foot">
        <span class="status-dot" :class="sync.online ? 'online' : 'offline'"></span>
        {{ sync.online ? '实时同步中' : '连接中断' }}
      </div>
    </aside>

    <el-drawer v-model="drawer" direction="ltr" size="260px" :with-header="false" class="mobile-drawer">
      <div class="brand" style="padding: 16px 14px 10px">
        <div class="brand-mark">仓</div>
        <div>
          <div class="brand-name">库存台账</div>
          <div class="brand-sub">INVENTORY LEDGER</div>
        </div>
      </div>
      <el-menu :default-active="activeMenu" class="side-menu" @select="go">
        <el-menu-item v-for="item in menu" :key="item.path" :index="item.path">
          <el-icon><component :is="item.icon" /></el-icon>
          <span>{{ item.label }}</span>
        </el-menu-item>
      </el-menu>
    </el-drawer>

    <div class="main">
      <header class="topbar">
        <div class="topbar-left">
          <el-button class="menu-btn" text circle @click="drawer = true">
            <el-icon size="20"><Menu /></el-icon>
          </el-button>
          <div>
            <div class="top-title">{{ route.meta.title || '库存管理台账' }}</div>
            <div class="top-sub hide-mobile">
              {{ auth.isAdmin ? '管理员视图' : '员工视图' }} · {{ sync.lastSync ? `最近同步 ${timeText}` : '同步初始化中' }}
            </div>
          </div>
        </div>
        <div class="topbar-right">
          <div class="sync-chip hide-mobile" :title="sync.version">
            <span class="status-dot" :class="sync.online ? 'online' : 'offline'"></span>
            {{ sync.version || 'v-' }}
          </div>
          <el-tooltip content="通知中心" placement="bottom">
            <el-badge :value="notify.unread" :hidden="notify.unread === 0" :max="99">
              <el-button text circle @click="$router.push('/notifications')">
                <el-icon size="20"><Bell /></el-icon>
              </el-button>
            </el-badge>
          </el-tooltip>
          <el-dropdown trigger="click" @command="onCommand">
            <div class="user-chip">
              <div class="avatar">{{ initial }}</div>
              <div class="user-meta hide-mobile">
                <div class="user-name">{{ auth.user?.displayName || auth.user?.username }}</div>
                <div class="user-role">{{ auth.isAdmin ? '管理员' : '普通员工' }}</div>
              </div>
              <el-icon class="hide-mobile"><ArrowDown /></el-icon>
            </div>
            <template #dropdown>
              <el-dropdown-menu>
                <el-dropdown-item command="profile">个人中心</el-dropdown-item>
                <el-dropdown-item command="notifications">通知中心</el-dropdown-item>
                <el-dropdown-item divided command="logout">退出登录</el-dropdown-item>
              </el-dropdown-menu>
            </template>
          </el-dropdown>
        </div>
      </header>

      <main class="content">
        <router-view v-slot="{ Component }">
          <component :is="Component" />
        </router-view>
      </main>
    </div>
  </div>
</template>

<script setup>
import { computed, onBeforeUnmount, onMounted, ref, watch } from 'vue'
import { useRoute, useRouter } from 'vue-router'
import { ElMessageBox } from 'element-plus'
import { useAuthStore } from '../stores/auth'
import { useSyncStore } from '../stores/sync'
import { useNotifyStore } from '../stores/notify'

const auth = useAuthStore()
const sync = useSyncStore()
const notify = useNotifyStore()
const route = useRoute()
const router = useRouter()
const drawer = ref(false)

const adminMenu = [
  { path: '/dashboard', label: '工作台', icon: 'DataBoard' },
  { path: '/goods', label: '货物台账', icon: 'Box' },
  { path: '/inbound', label: '入库管理', icon: 'Download' },
  { path: '/outbound?status=PENDING', label: '出库审核', icon: 'Stamp' },
  { path: '/outbound', label: '出库记录', icon: 'Upload' },
  { path: '/transfers', label: '库存调拨', icon: 'Sort' },
  { path: '/stocktakes', label: '库存盘点', icon: 'Finished' },
  { path: '/batches', label: '批次管理', icon: 'Collection' },
  { path: '/flows', label: '库存流水', icon: 'Tickets' },
  { path: '/reports', label: '报表中心', icon: 'DataAnalysis' },
  { path: '/departments', label: '部门管理', icon: 'OfficeBuilding' },
  { path: '/users', label: '用户管理', icon: 'User' },
  { path: '/logs', label: '操作日志', icon: 'Document' },
  { path: '/settings', label: '系统设置', icon: 'Setting' },
  { path: '/notifications', label: '通知中心', icon: 'Bell' },
  { path: '/profile', label: '个人中心', icon: 'UserFilled' }
]

const staffMenu = [
  { path: '/my-requests', label: '我的出库申请', icon: 'Tickets' },
  { path: '/notifications', label: '通知中心', icon: 'Bell' },
  { path: '/profile', label: '个人中心', icon: 'UserFilled' }
]

const menu = computed(() => (auth.isAdmin ? adminMenu : staffMenu))
const initial = computed(() => (auth.user?.displayName || auth.user?.username || 'U').slice(0, 1))
const timeText = computed(() => {
  if (!sync.lastSync) return ''
  return sync.lastSync.toLocaleTimeString('zh-CN', { hour12: false })
})

const activeMenu = computed(() => {
  if (route.path === '/outbound' && route.query.status === 'PENDING') {
    return '/outbound?status=PENDING'
  }
  return route.path
})

function go(index) {
  drawer.value = false
  if (route.path === index.split('?')[0] && route.fullPath === index) return
  router.push(index)
}

async function onCommand(command) {
  if (command === 'profile') {
    router.push('/profile')
  } else if (command === 'notifications') {
    router.push('/notifications')
  } else if (command === 'logout') {
    try {
      await ElMessageBox.confirm('确认退出登录？', '提示', { type: 'warning' })
    } catch (ignored) {
      return
    }
    await auth.logout()
    notify.disconnect()
    sync.stopPolling()
    router.replace('/login')
  }
}

onMounted(() => {
  sync.startPolling(3000)
  notify.connect()
})

onBeforeUnmount(() => {
  sync.stopPolling()
  notify.disconnect()
})

watch(
  () => route.meta.title,
  (title) => {
    document.title = title ? `${title} · 库存管理台账` : '库存管理台账系统'
  },
  { immediate: true }
)
</script>

<style scoped>
.layout {
  display: flex;
  min-height: 100vh;
  background: var(--canvas);
}

.sidebar {
  width: 232px;
  flex: 0 0 232px;
  background: linear-gradient(180deg, #0b1220, #0f1f2b 60%, #0b1220);
  color: #cbd5e1;
  display: flex;
  flex-direction: column;
  position: sticky;
  top: 0;
  height: 100vh;
}

.brand {
  display: flex;
  align-items: center;
  gap: 10px;
  padding: 18px 16px 14px;
}

.brand-mark {
  width: 36px;
  height: 36px;
  border-radius: 10px;
  background: linear-gradient(135deg, #0f766e, #2dd4bf);
  display: grid;
  place-items: center;
  color: #04201d;
  font-weight: 900;
}

.brand-name {
  font-size: 15px;
  font-weight: 700;
  color: #f8fafc;
  letter-spacing: 0.5px;
}

.brand-sub {
  font-size: 9px;
  letter-spacing: 1.6px;
  color: #5c7183;
  margin-top: 2px;
}

.menu-scroll {
  flex: 1;
  overflow: hidden;
}

.side-menu {
  border-right: none;
  background: transparent;
  padding: 6px 8px;
}

.side-menu :deep(.el-menu-item) {
  color: #a8b6c4;
  border-radius: 8px;
  margin: 2px 0;
  height: 42px;
}

.side-menu :deep(.el-menu-item:hover) {
  background: rgba(45, 212, 191, 0.08);
  color: #e2e8f0;
}

.side-menu :deep(.el-menu-item.is-active) {
  background: linear-gradient(90deg, rgba(15, 118, 110, 0.55), rgba(15, 118, 110, 0.15));
  color: #5eead4;
  font-weight: 600;
}

.sidebar-foot {
  padding: 12px 18px 16px;
  font-size: 12px;
  color: #7b8b9a;
  border-top: 1px solid rgba(148, 163, 184, 0.12);
}

.main {
  flex: 1;
  min-width: 0;
  display: flex;
  flex-direction: column;
}

.topbar {
  height: 62px;
  background: rgba(255, 255, 255, 0.92);
  backdrop-filter: blur(8px);
  border-bottom: 1px solid var(--line);
  display: flex;
  align-items: center;
  justify-content: space-between;
  padding: 0 20px;
  position: sticky;
  top: 0;
  z-index: 20;
}

.topbar-left {
  display: flex;
  align-items: center;
  gap: 10px;
  min-width: 0;
}

.menu-btn {
  display: none;
}

.top-title {
  font-size: 15px;
  font-weight: 700;
}

.top-sub {
  font-size: 11px;
  color: var(--muted);
  margin-top: 2px;
}

.topbar-right {
  display: flex;
  align-items: center;
  gap: 10px;
}

.sync-chip {
  display: flex;
  align-items: center;
  gap: 6px;
  font-size: 12px;
  color: var(--muted);
  background: #f8fafc;
  border: 1px solid var(--line);
  border-radius: 999px;
  padding: 5px 10px;
  font-family: monospace;
}

.user-chip {
  display: flex;
  align-items: center;
  gap: 8px;
  cursor: pointer;
  padding: 4px 6px;
  border-radius: 10px;
}

.user-chip:hover {
  background: #f1f5f9;
}

.avatar {
  width: 32px;
  height: 32px;
  border-radius: 50%;
  background: linear-gradient(135deg, #0f766e, #2dd4bf);
  color: #fff;
  display: grid;
  place-items: center;
  font-weight: 700;
  font-size: 13px;
}

.user-name {
  font-size: 13px;
  font-weight: 600;
  line-height: 1.1;
}

.user-role {
  font-size: 11px;
  color: var(--muted);
}

.content {
  flex: 1;
  min-height: 0;
}

@media (max-width: 768px) {
  .menu-btn {
    display: inline-flex;
  }
  .sidebar {
    display: none;
  }
  .topbar {
    height: 56px;
    padding: 0 10px;
  }
  .topbar-right {
    gap: 2px;
  }
  .user-chip {
    padding: 2px;
  }
}
</style>
