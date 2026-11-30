import axios from 'axios'
import { ElMessage } from 'element-plus'
import { useAuthStore } from '../stores/auth'
import { useSyncStore } from '../stores/sync'

const instance = axios.create({
  baseURL: '/api',
  withCredentials: true,
  timeout: 30000
})

const sleep = (ms) => new Promise((resolve) => setTimeout(resolve, ms))

instance.interceptors.request.use((config) => {
  const auth = useAuthStore()
  const sync = useSyncStore()
  if (auth.csrfToken && !config.skipCsrf) {
    config.headers['X-CSRF-Token'] = auth.csrfToken
  }
  const method = (config.method || 'get').toLowerCase()
  if (['post', 'put', 'patch', 'delete'].includes(method) && !config.skipBaseVersion) {
    if (sync.version) {
      config.headers['X-Base-Version'] = sync.version
    }
  }
  return config
})

async function request(config, attempt = 0) {
  try {
    const res = await instance.request(config)
    const serverVersion = res.headers['x-server-version']
    if (serverVersion) {
      const sync = useSyncStore()
      sync.version = serverVersion
    }
    if (config.responseType === 'blob') {
      return res
    }
    return res.data && Object.prototype.hasOwnProperty.call(res.data, 'data') ? res.data.data : res.data
  } catch (err) {
    const status = err.response?.status
    const payload = err.response?.data
    const apiMessage = payload?.message || err.message || '请求失败'

    if (status === 409 && attempt < 3) {
      const sync = useSyncStore()
      try {
        await sync.refreshNow()
      } catch (ignored) {
        // 忽略刷新失败，继续按退避重试
      }
      const nextConfig = {
        ...config,
        headers: { ...(config.headers || {}) }
      }
      nextConfig.headers['X-Base-Version'] = sync.version
      const latest = payload?.data?.latest
      if (config.data && typeof config.data === 'object' && !(config.data instanceof FormData)
        && latest && latest.version != null && Object.prototype.hasOwnProperty.call(config.data, 'version')) {
        nextConfig.data = { ...config.data, version: Number(latest.version) }
      }
      await sleep([300, 600, 1200][attempt] || 1200)
      return request(nextConfig, attempt + 1)
    }

    if (status === 401) {
      const auth = useAuthStore()
      auth.clear()
      import('../router').then(({ default: router }) => {
        if (router.currentRoute.value.path !== '/login') {
          router.push({ path: '/login', query: { redirect: router.currentRoute.value.fullPath } })
        }
      })
    } else if (status === 403) {
      ElMessage.error(apiMessage || '无权限执行该操作')
    } else if (status === 409) {
      ElMessage.warning('数据已冲突，已尝试自动刷新，请重试')
      const sync = useSyncStore()
      sync.refreshNow().catch(() => {})
    } else if (status === 422 || status === 400) {
      ElMessage.error(apiMessage)
    } else if (status >= 500) {
      ElMessage.error('服务端异常，请稍后重试')
    } else if (!err.response) {
      ElMessage.error('网络异常，请检查服务是否可用')
    }

    const error = new Error(apiMessage)
    error.status = status
    error.data = payload?.data
    error.code = payload?.code
    throw error
  }
}

export const api = {
  get: (url, params, options = {}) => request({ method: 'get', url, params, ...options }),
  post: (url, data, options = {}) => request({ method: 'post', url, data, ...options }),
  patch: (url, data, options = {}) => request({ method: 'patch', url, data, ...options }),
  put: (url, data, options = {}) => request({ method: 'put', url, data, ...options }),
  delete: (url, options = {}) => request({ method: 'delete', url, ...options }),
  upload: (file) => {
    const form = new FormData()
    form.append('file', file)
    return request({ method: 'post', url: '/files/upload', data: form })
  },
  download: async (url, data, filename) => {
    const res = await request({
      method: 'post',
      url,
      data,
      responseType: 'blob'
    })
    const blob = new Blob([res.data], {
      type: res.headers['content-type'] || 'application/octet-stream'
    })
    const link = document.createElement('a')
    const href = URL.createObjectURL(blob)
    link.href = href
    link.download = filename || 'export.xlsx'
    document.body.appendChild(link)
    link.click()
    document.body.removeChild(link)
    URL.revokeObjectURL(href)
  },
  downloadGet: async (url, params, filename) => {
    const res = await request({
      method: 'get',
      url,
      params,
      responseType: 'blob'
    })
    const blob = new Blob([res.data], {
      type: res.headers['content-type'] || 'application/octet-stream'
    })
    const link = document.createElement('a')
    const href = URL.createObjectURL(blob)
    link.href = href
    link.download = filename || 'export.xlsx'
    document.body.appendChild(link)
    link.click()
    document.body.removeChild(link)
    URL.revokeObjectURL(href)
  }
}
