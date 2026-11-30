import { createRouter, createWebHistory } from 'vue-router'
import { useAuthStore } from '../stores/auth'

const LayoutView = () => import('../views/LayoutView.vue')
const LoginView = () => import('../views/LoginView.vue')
const DashboardView = () => import('../views/DashboardView.vue')
const GoodsListView = () => import('../views/GoodsListView.vue')
const GoodsFormView = () => import('../views/GoodsFormView.vue')
const GoodsDetailView = () => import('../views/GoodsDetailView.vue')
const InboundView = () => import('../views/InboundView.vue')
const OutboundView = () => import('../views/OutboundView.vue')
const MyRequestsView = () => import('../views/MyRequestsView.vue')
const OutboundFormView = () => import('../views/OutboundFormView.vue')
const TransfersView = () => import('../views/TransfersView.vue')
const StocktakesView = () => import('../views/StocktakesView.vue')
const BatchesView = () => import('../views/BatchesView.vue')
const FlowsView = () => import('../views/FlowsView.vue')
const ReportsView = () => import('../views/ReportsView.vue')
const LogsView = () => import('../views/LogsView.vue')
const SettingsView = () => import('../views/SettingsView.vue')
const DepartmentsView = () => import('../views/DepartmentsView.vue')
const UsersView = () => import('../views/UsersView.vue')
const NotificationsView = () => import('../views/NotificationsView.vue')
const ProfileView = () => import('../views/ProfileView.vue')

const routes = [
  {
    path: '/login',
    component: LoginView,
    meta: { public: true, title: '登录' }
  },
  {
    path: '/',
    component: LayoutView,
    children: [
      { path: '', redirect: '/dashboard' },
      { path: 'dashboard', component: DashboardView, meta: { roles: ['ADMIN'], title: '工作台' } },
      { path: 'goods', component: GoodsListView, meta: { roles: ['ADMIN'], title: '货物台账' } },
      { path: 'goods/new', component: GoodsFormView, meta: { roles: ['ADMIN'], title: '新增货物' } },
      { path: 'goods/:id', component: GoodsDetailView, meta: { roles: ['ADMIN'], title: '货物详情' } },
      { path: 'goods/:id/edit', component: GoodsFormView, meta: { roles: ['ADMIN'], title: '编辑货物' } },
      { path: 'departments', component: DepartmentsView, meta: { roles: ['ADMIN'], title: '部门管理' } },
      { path: 'users', component: UsersView, meta: { roles: ['ADMIN'], title: '用户管理' } },
      { path: 'inbound', component: InboundView, meta: { roles: ['ADMIN'], title: '入库管理' } },
      { path: 'outbound', component: OutboundView, meta: { roles: ['ADMIN'], title: '出库管理' } },
      { path: 'transfers', component: TransfersView, meta: { roles: ['ADMIN'], title: '库存调拨' } },
      { path: 'stocktakes', component: StocktakesView, meta: { roles: ['ADMIN'], title: '库存盘点' } },
      { path: 'batches', component: BatchesView, meta: { roles: ['ADMIN'], title: '批次管理' } },
      { path: 'flows', component: FlowsView, meta: { roles: ['ADMIN'], title: '库存流水' } },
      { path: 'reports', component: ReportsView, meta: { roles: ['ADMIN'], title: '报表中心' } },
      { path: 'logs', component: LogsView, meta: { roles: ['ADMIN'], title: '操作日志' } },
      { path: 'settings', component: SettingsView, meta: { roles: ['ADMIN'], title: '系统设置' } },
      { path: 'my-requests', component: MyRequestsView, meta: { roles: ['STAFF'], title: '我的出库申请' } },
      { path: 'my-requests/new', component: OutboundFormView, meta: { roles: ['STAFF'], title: '新建出库申请' } },
      { path: 'my-requests/:id', component: OutboundFormView, meta: { roles: ['STAFF'], title: '编辑出库申请' } },
      { path: 'notifications', component: NotificationsView, meta: { title: '通知中心' } },
      { path: 'profile', component: ProfileView, meta: { title: '个人中心' } }
    ]
  },
  { path: '/:pathMatch(.*)*', redirect: '/' }
]

const router = createRouter({
  history: createWebHistory(),
  routes,
  scrollBehavior: () => ({ top: 0 })
})

router.beforeEach(async (to) => {
  const auth = useAuthStore()
  if (!auth.initialized) {
    await auth.fetchMe()
  }
  if (to.meta.public) {
    if (auth.isLoggedIn && to.path === '/login') {
      return auth.homePath
    }
    return true
  }
  if (!auth.isLoggedIn) {
    return { path: '/login', query: { redirect: to.fullPath } }
  }
  if (to.path === '/' || (to.path === '/dashboard' && !auth.isAdmin)) {
    return auth.homePath
  }
  if (to.meta.roles && !to.meta.roles.includes(auth.user.role)) {
    return auth.homePath
  }
  return true
})

export default router
