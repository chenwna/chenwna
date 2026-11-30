<template>
  <div class="page">
    <div class="page-head">
      <div>
        <h2 class="page-title">操作日志</h2>
        <div class="page-sub">增删改、审核、导入导出、登录失败与权限拒绝全量留痕</div>
      </div>
      <el-button :loading="loading" @click="reload">刷新</el-button>
    </div>

    <div class="card">
      <div class="toolbar">
        <el-input v-model="keyword" placeholder="搜索内容 / 操作人" clearable style="width: 220px"
                  @keyup.enter="search" @clear="search" />
        <el-select v-model="module" placeholder="全部模块" clearable style="width: 150px" @change="search">
          <el-option v-for="m in modules" :key="m" :label="m" :value="m" />
        </el-select>
        <el-select v-model="actionType" placeholder="全部动作" clearable style="width: 150px" @change="search">
          <el-option v-for="a in actions" :key="a" :label="a" :value="a" />
        </el-select>
        <el-date-picker v-model="range" type="daterange" value-format="YYYY-MM-DD"
                        start-placeholder="开始日期" end-placeholder="结束日期" style="width: 250px"
                        @change="search" />
        <el-button type="primary" plain @click="search">查询</el-button>
      </div>

      <div class="table-wrap">
        <el-table :data="rows" v-loading="loading" size="small">
          <el-table-column prop="createdAt" label="时间" width="165" />
          <el-table-column prop="operatorName" label="操作人" width="110" />
          <el-table-column prop="role" label="角色" width="90" />
          <el-table-column prop="actionType" label="动作" width="130" />
          <el-table-column prop="module" label="模块" width="120" />
          <el-table-column prop="content" label="操作内容" min-width="260" show-overflow-tooltip />
          <el-table-column prop="beforeSummary" label="操作前" min-width="160" show-overflow-tooltip />
          <el-table-column prop="afterSummary" label="操作后" min-width="160" show-overflow-tooltip />
          <el-table-column prop="ip" label="IP" width="130" />
        </el-table>
      </div>
      <div style="display: flex; justify-content: flex-end; margin-top: 12px">
        <el-pagination background layout="total, prev, pager, next, sizes" :total="total"
                       :current-page="page" :page-size="size" :page-sizes="[20, 50, 100]"
                       @current-change="onPage" @size-change="onSize" />
      </div>
    </div>
  </div>
</template>

<script setup>
import { onMounted, ref } from 'vue'
import { api } from '../api/http'

const rows = ref([])
const total = ref(0)
const page = ref(1)
const size = ref(20)
const keyword = ref('')
const module = ref('')
const actionType = ref('')
const range = ref([])
const loading = ref(false)

const modules = ['AUTH', 'GOODS', 'DEPARTMENT', 'USER', 'INBOUND', 'OUTBOUND_REQUEST', 'OUTBOUND', 'TRANSFER',
  'STOCKTAKE', 'BATCH', 'SETTINGS']
const actions = ['CREATE', 'UPDATE', 'DELETE', 'SUBMIT', 'WITHDRAW', 'CANCEL', 'APPROVE', 'REJECT',
  'APPROVE_FAIL', 'INBOUND', 'TRANSFER', 'STOCKTAKE', 'SCRAP', 'VOID', 'LOGIN_SUCCESS', 'LOGIN_FAIL',
  'LOGIN_LOCKED', 'CHANGE_PASSWORD', 'RESET_PASSWORD', 'LOGOUT']

async function reload() {
  loading.value = true
  try {
    const data = await api.get('/logs', {
      keyword: keyword.value || undefined,
      module: module.value || undefined,
      actionType: actionType.value || undefined,
      start: range.value?.[0] || undefined,
      end: range.value?.[1] || undefined,
      page: page.value,
      size: size.value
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

function onSize(value) {
  size.value = value
  page.value = 1
  reload()
}

onMounted(reload)
</script>
