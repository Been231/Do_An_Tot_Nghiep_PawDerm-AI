/**
 * PawDerm AI - Cấu hình chung cho API Services & JWT Bearer Token
 */
import { supabase } from '../supabaseClient';

export const API_BASE_URL = (
  import.meta.env.VITE_API_BASE_URL || 'http://127.0.0.1:8000/api'
).replace(/\/+$/, '');
export { supabase };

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
    const savedUser = localStorage.getItem('pawderm_user');
    if (savedUser) {
      const parsed = JSON.parse(savedUser);
      if (parsed?.role) {
        headers['X-User-Role'] = parsed.role;
      }
    }
  } catch {
    // ignore storage errors
  }
  return headers;
}
