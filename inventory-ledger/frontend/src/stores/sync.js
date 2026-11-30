import { defineStore } from 'pinia'
import { api } from '../api/http'

export const useSyncStore = defineStore('sync', {
  state: () => ({
    version: '',
    snapshot: null,
    revision: 0,
    online: true,
    lastSync: null,
    timer: null,
    polling: false,
    conflict: null
  }),
  actions: {
    async refreshNow() {
      const versionData = await api.get('/sync/version', null, { skipBaseVersion: true })
      const version = versionData.version
      if (version !== this.version) {
        const snapshot = await api.get('/sync/snapshot', { baseVersion: version }, {
          skipBaseVersion: true
        })
        this.apply(version, snapshot)
      } else {
        this.version = version
      }
      return this.version
    },
    apply(version, snapshot) {
      this.version = version
      this.snapshot = snapshot
      this.revision += 1
      this.lastSync = new Date()
      this.online = true
    },
    async poll() {
      if (this.polling) return
      this.polling = true
      try {
        const versionData = await api.get('/sync/version', null, { skipBaseVersion: true })
        if (versionData.version !== this.version) {
          const snapshot = await api.get('/sync/snapshot', { baseVersion: versionData.version }, {
            skipBaseVersion: true
          })
          this.apply(versionData.version, snapshot)
        } else {
          this.version = versionData.version
          this.online = true
        }
      } catch (err) {
        this.online = false
      } finally {
        this.polling = false
      }
    },
    startPolling(intervalMs = 3000) {
      if (this.timer) return
      this.poll()
      this.timer = setInterval(() => this.poll(), intervalMs)
    },
    stopPolling() {
      if (this.timer) {
        clearInterval(this.timer)
        this.timer = null
      }
    }
  }
})
