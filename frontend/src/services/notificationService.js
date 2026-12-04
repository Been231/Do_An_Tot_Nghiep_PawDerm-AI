/**
 * PawDerm AI - Dịch vụ Thông báo (polling định kỳ)
 */
import { API_BASE_URL, getAuthHeaders } from './apiConfig';

export const notificationService = {
  async getNotifications(userId, role = 'customer') {
    if (!userId) return [];
    try {
      const params = new URLSearchParams({ user_id: userId, role });
      const res = await fetch(`${API_BASE_URL}/notifications?${params}`, { headers: getAuthHeaders() });
      if (!res.ok) return [];
      const data = await res.json();
      return data.notifications || [];
    } catch {
      return [];
    }
  }
};
