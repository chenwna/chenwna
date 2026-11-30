import { defineStore } from 'pinia'
import { ElNotification } from 'element-plus'
import { api } from '../api/http'
import { NOTIFICATION_TYPE } from '../utils/format'

export const useNotifyStore = defineStore('notify', {
  state: () => ({
    unread: 0,
    connected: false,
    source: null,
    timer: null
  }),
  actions: {
    async fetchUnread() {
      try {
        const data = await api.get('/notifications/unread-count', null, { skipBaseVersion: true })
        this.unread = Number(data.unread || 0)
      } catch (ignored) {
        // 忽略
      }
    },
    connect() {
      if (typeof EventSource === 'undefined') {
        this.startFallback()
        return
      }
      try {
        this.source = new EventSource('/api/notifications/stream', { withCredentials: true })
        this.source.addEventListener('connected', () => {
          this.connected = true
        })
        this.source.addEventListener('notification', (event) => {
          this.unread += 1
          try {
            const payload = JSON.parse(event.data)
            ElNotification({
              title: payload.title || '新通知',
              message: payload.content || '',
              type: 'info',
              duration: 4500
            })
          } catch (ignored) {
            // 忽略解析失败
          }
        })
        this.source.onerror = () => {
          this.connected = false
          this.startFallback()
        }
      } catch (ignored) {
        this.startFallback()
      }
      this.fetchUnread()
      this.startFallback()
    },
    startFallback() {
      if (this.timer) return
      this.timer = setInterval(() => this.fetchUnread(), 3000)
    },
    disconnect() {
      if (this.source) {
        this.source.close()
        this.source = null
      }
      if (this.timer) {
        clearInterval(this.timer)
        this.timer = null
      }
      this.connected = false
      this.unread = 0
    },
    typeLabel(type) {
      return NOTIFICATION_TYPE[type] || type
    }
  }
})
