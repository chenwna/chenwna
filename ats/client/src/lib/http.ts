import axios from 'axios';

export const http = axios.create({
  baseURL: '/api',
  timeout: 30000,
});

http.interceptors.request.use((config) => {
  const devUser = typeof localStorage !== 'undefined' ? localStorage.getItem('ats-dev-user') : null;
  (config.headers as Record<string, string>)['x-dev-user-id'] = devUser || 'u-admin';
  return config;
});

export interface PaginatedResponse<T> {
  items: T[];
  total: number;
  page: number;
  pageSize: number;
}

export const qs = (params: Record<string, unknown>) => {
  const search = new URLSearchParams();
  Object.entries(params).forEach(([key, value]) => {
    if (value !== undefined && value !== null && value !== '') {
      search.set(key, String(value));
    }
  });
  return search.toString();
};
