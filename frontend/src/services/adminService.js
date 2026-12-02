/**
 * PawDerm AI - Dịch vụ Quản trị Hệ thống (Admin Service)
 * Quản lý người dùng, từ điển bệnh học, dataset active learning & dashboard
 */
import { API_BASE_URL, getAuthHeaders } from './apiConfig';

export const adminService = {
  /**
   * Lấy danh sách người dùng (khách hàng, bác sĩ, quản trị viên)
   */
  async getAdminUsers() {
    const res = await fetch(`${API_BASE_URL}/admin/users`, {
      headers: getAuthHeaders()
    });
    if (!res.ok) throw new Error('Không thể tải danh sách người dùng');
    const data = await res.json();
    return data.users || [];
  },

  /**
   * Cấp tài khoản mới (Bác sĩ thú y / Khách hàng / Admin)
   */
  async createAdminUser(payload) {
    const res = await fetch(`${API_BASE_URL}/admin/users`, {
      method: 'POST',
      headers: getAuthHeaders({ 'Content-Type': 'application/json' }),
      body: JSON.stringify(payload)
    });
    const data = await res.json();
    if (!res.ok || data.success === false) {
      throw new Error(data.detail || data.error || 'Không thể cấp tài khoản mới');
    }
    return data;
  },

  /**
   * Cập nhật thông tin tài khoản, vai trò, chuyên khoa, nơi công tác
   */
  async updateAdminUser(userId, payload) {
    const res = await fetch(`${API_BASE_URL}/admin/users/${userId}`, {
      method: 'PUT',
      headers: getAuthHeaders({ 'Content-Type': 'application/json' }),
      body: JSON.stringify(payload)
    });
    const data = await res.json();
    if (!res.ok || data.success === false) {
      throw new Error(data.detail || data.error || 'Không thể cập nhật tài khoản');
    }
    return data;
  },

  /**
   * Khóa/mở khóa hoặc phê duyệt trạng thái tài khoản
   */
  async setUserStatus(userId, status) {
    const res = await fetch(`${API_BASE_URL}/admin/users/${userId}/status`, {
      method: 'PUT',
      headers: getAuthHeaders({ 'Content-Type': 'application/json' }),
      body: JSON.stringify({ status })
    });
    return await res.json();
  },

  /**
   * Gửi email trực tiếp tới Bác sĩ thú y (cấp lại tài khoản, thông báo ca bệnh, lịch trực...)
   */
  async sendEmailToDoctor(payload) {
    const res = await fetch(`${API_BASE_URL}/admin/send-email-to-doctor`, {
      method: 'POST',
      headers: getAuthHeaders({ 'Content-Type': 'application/json' }),
      body: JSON.stringify(payload)
    });
    const data = await res.json();
    if (!res.ok || data.success === false) {
      throw new Error(data.detail || data.error || 'Không thể gửi email cho bác sĩ');
    }
    return data;
  },

  /**
   * Lấy toàn bộ từ điển bệnh học ngoài da
   */
  async getDiseaseDictionary() {
    const res = await fetch(`${API_BASE_URL}/admin/diseases`, {
      headers: getAuthHeaders()
    });
    if (!res.ok) throw new Error('Không thể tải từ điển bệnh');
    const data = await res.json();
    return data.diseases || [];
  },

  /**
   * Thêm hoặc sửa một bệnh trong từ điển (CRUD)
   */
  async saveDisease(disease) {
    const res = await fetch(`${API_BASE_URL}/admin/diseases`, {
      method: 'POST',
      headers: getAuthHeaders({ 'Content-Type': 'application/json' }),
      body: JSON.stringify(disease)
    });
    return await res.json();
  },

  /**
   * Xóa một bệnh khỏi từ điển bệnh học
   */
  async deleteDisease(key) {
    const res = await fetch(`${API_BASE_URL}/admin/diseases/${key}`, {
      method: 'DELETE',
      headers: getAuthHeaders()
    });
    return await res.json();
  },

  /**
   * Quản lý tập dữ liệu hình ảnh người dùng (chỉ lọc ca bác sĩ sửa nếu onlyCorrected = true)
   */
  async getAdminDataset(onlyCorrected = false) {
    const res = await fetch(`${API_BASE_URL}/admin/dataset?only_corrected=${onlyCorrected}`, {
      headers: getAuthHeaders()
    });
    if (!res.ok) throw new Error('Không thể tải tập dữ liệu');
    const data = await res.json();
    return data.dataset || [];
  },

  /**
   * Xuất tập dữ liệu Retrain kèm nhãn chuẩn Bác sĩ thành file JSON Manifest
   */
  async exportDataset() {
    const res = await fetch(`${API_BASE_URL}/admin/dataset/export`, {
      headers: getAuthHeaders()
    });
    if (!res.ok) throw new Error('Lỗi xuất tập dữ liệu');
    return await res.json();
  },

  /**
   * Lấy số liệu thống kê tổng thể cho Dashboard Admin
   */
  async getDashboardMetrics() {
    const res = await fetch(`${API_BASE_URL}/admin/dashboard`, {
      headers: getAuthHeaders()
    });
    if (!res.ok) throw new Error('Lỗi tải số liệu thống kê');
    const data = await res.json();
    return data.metrics;
  },

  /**
   * Lấy trạng thái quy trình Active Learning & Auto-Retrain
   */
  async getRetrainStatus() {
    const res = await fetch(`${API_BASE_URL}/admin/retrain/status`, {
      headers: getAuthHeaders()
    });
    if (!res.ok) throw new Error('Không thể lấy trạng thái retrain');
    const data = await res.json();
    return data.status;
  },

  /**
   * Kích hoạt tiến trình Active Learning Huấn luyện lại mô hình
   */
  async triggerRetrain(triggeredBy = 'Admin Quản trị viên') {
    const res = await fetch(`${API_BASE_URL}/admin/retrain/trigger`, {
      method: 'POST',
      headers: getAuthHeaders({ 'Content-Type': 'application/json' }),
      body: JSON.stringify({ triggered_by: triggeredBy })
    });
    return await res.json();
  },

  /**
   * Lấy lịch sử các phiên bản mô hình đã Retrain
   */
  async getRetrainHistory() {
    const res = await fetch(`${API_BASE_URL}/admin/retrain/history`, {
      headers: getAuthHeaders()
    });
    if (!res.ok) throw new Error('Không thể lấy lịch sử retrain');
    const data = await res.json();
    return data.history || [];
  }
};
