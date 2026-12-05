/**
 * PawDerm AI - Dịch vụ Quản lý Hồ sơ Thú cưng (Pet Service)
 * Mọi truy cập dữ liệu đi qua Backend API (có kiểm tra JWT), không gọi thẳng Supabase.
 */
import { API_BASE_URL, getAuthHeaders } from './apiConfig';

async function readError(res, fallback) {
  const data = await res.json().catch(() => ({}));
  return new Error(data.detail || fallback);
}

export const petService = {
  /**
   * Lấy danh sách thú cưng của khách hàng
   */
  async getPets(userId) {
    try {
      const res = await fetch(`${API_BASE_URL}/pets?user_id=${userId}`, { headers: getAuthHeaders() });
      if (res.ok) {
        const data = await res.json();
        return data.pets || [];
      }
    } catch (err) {
      console.warn('Không tải được danh sách thú cưng:', err);
    }
    return [];
  },

  /**
   * Tạo hồ sơ thú cưng mới
   */
  async createPet(userId, pet) {
    const res = await fetch(`${API_BASE_URL}/pets`, {
      method: 'POST',
      headers: getAuthHeaders({ 'Content-Type': 'application/json' }),
      body: JSON.stringify({ user_id: userId, pet })
    });
    if (!res.ok) throw await readError(res, 'Không tạo được hồ sơ thú cưng!');
    return await res.json();
  },

  /**
   * Sửa hồ sơ thú cưng
   */
  async updatePet(petId, pet) {
    const res = await fetch(`${API_BASE_URL}/pets/${petId}`, {
      method: 'PUT',
      headers: getAuthHeaders({ 'Content-Type': 'application/json' }),
      body: JSON.stringify({ pet })
    });
    if (!res.ok) throw await readError(res, 'Không cập nhật được hồ sơ thú cưng!');
    return await res.json();
  },

  /**
   * Xóa hồ sơ thú cưng
   */
  async deletePet(petId) {
    const res = await fetch(`${API_BASE_URL}/pets/${petId}`, { method: 'DELETE', headers: getAuthHeaders() });
    if (!res.ok) throw await readError(res, 'Không xóa được hồ sơ thú cưng!');
    return await res.json();
  }
};
