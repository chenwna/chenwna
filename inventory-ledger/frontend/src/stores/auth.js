import { defineStore } from 'pinia'
import { api } from '../api/http'

export const useAuthStore = defineStore('auth', {
  state: () => ({
    user: null,
    csrfToken: '',
    initialized: false
  }),
  getters: {
    isLoggedIn: (state) => !!state.user,
    isAdmin: (state) => state.user?.role === 'ADMIN',
    homePath: (state) => (state.user?.role === 'ADMIN' ? '/dashboard' : '/my-requests')
  },
  actions: {
    async login(username, password) {
      const data = await api.post('/auth/login', { username, password }, {
        skipBaseVersion: true,
        skipCsrf: true
      })
      this.user = data.user
      this.csrfToken = data.csrfToken
      this.initialized = true
      return data.user
    },
    async fetchMe() {
      try {
        const data = await api.get('/auth/me', null, { skipBaseVersion: true })
        this.user = data.user
        this.csrfToken = data.csrfToken
      } catch (err) {
        this.user = null
        this.csrfToken = ''
      } finally {
        this.initialized = true
      }
    },
    async changePassword(oldPassword, newPassword) {
      await api.post('/auth/change-password', { oldPassword, newPassword }, { skipBaseVersion: true })
    },
    clear() {
      this.user = null
      this.csrfToken = ''
      this.initialized = true
    },
    async logout() {
      try {
        await api.post('/auth/logout', {}, { skipBaseVersion: true })
      } catch (ignored) {
        // 退出失败也清理本地状态
      }
      this.clear()
    }
  }
})
