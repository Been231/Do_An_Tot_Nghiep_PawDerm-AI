/**
 * PawDerm AI - Cấu hình chung cho API Services & JWT Bearer Token
 */

export const API_BASE_URL = (
  import.meta.env.VITE_API_BASE_URL || 'http://127.0.0.1:8000/api'
).replace(/\/+$/, '');

export function saveAuthToken(token) {
  if (token) {
    localStorage.setItem('pawderm_token', token);
  }
}

export function clearAuthToken() {
  localStorage.removeItem('pawderm_token');
}

export function getAuthHeaders(extraHeaders = {}) {
  const headers = { ...extraHeaders };
  try {
    const token = localStorage.getItem('pawderm_token');
    if (token) {
      headers['Authorization'] = `Bearer ${token}`;
    }
  } catch {
    // ignore storage errors
  }
  return headers;
}

/** Thời điểm hết hạn (ms) của JWT đang lưu, hoặc 0 nếu không có / không đọc được. */
export function getTokenExpiry() {
  try {
    const token = localStorage.getItem('pawderm_token');
    if (!token) return 0;
    const payload = token.split('.')[1].replace(/-/g, '+').replace(/_/g, '/');
    const { exp } = JSON.parse(atob(payload));
    return exp ? exp * 1000 : 0;
  } catch {
    return 0;
  }
}
