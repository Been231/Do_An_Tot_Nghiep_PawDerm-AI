/**
 * PawDerm AI - Dịch vụ Đặt Lịch Khám Bệnh & Khám Sơ Bộ Bác Sĩ & Cổng Thanh Toán VietQR Tự Động
 * Đã tích hợp xác thực JWT Bearer Token (RBAC)
 */
import { API_BASE_URL, getAuthHeaders } from './apiConfig';

export const appointmentService = {
  /**
   * Khách hàng lấy danh sách lịch hẹn của mình
   */
  async getMyAppointments(userId) {
    const url = userId 
      ? `${API_BASE_URL}/appointments/my?user_id=${encodeURIComponent(userId)}`
      : `${API_BASE_URL}/appointments/my`;
    const res = await fetch(url, { headers: getAuthHeaders() });
    if (!res.ok) throw new Error('Không thể tải danh sách lịch hẹn');
    const data = await res.json();
    return data.appointments || [];
  },

  /**
   * Bác sĩ lấy danh sách lịch hẹn khám theo thứ tự bốc số STT kèm tổng quan hàng đợi
   */
  async getDoctorAppointments(filters = {}) {
    const params = new URLSearchParams();
    if (filters.date) params.append('date', filters.date);
    if (filters.time_slot) params.append('time_slot', filters.time_slot);
    if (filters.status) params.append('status', filters.status);
    const queryString = params.toString();
    const url = queryString ? `${API_BASE_URL}/appointments/doctor?${queryString}` : `${API_BASE_URL}/appointments/doctor`;
    const res = await fetch(url, { headers: getAuthHeaders() });
    if (!res.ok) throw new Error('Không thể tải danh sách lịch hẹn bác sĩ');
    const data = await res.json();
    return {
      appointments: data.appointments || [],
      summary: data.summary || {}
    };
  },

  /**
   * Bác sĩ gọi bệnh nhân vào phòng khám theo số thứ tự (in_progress)
   */
  async callPatient(appointmentId) {
    const res = await fetch(`${API_BASE_URL}/appointments/${appointmentId}/call-patient`, {
      method: 'POST',
      headers: getAuthHeaders()
    });
    if (!res.ok) throw new Error('Không thể gọi bệnh nhân vào phòng khám');
    return await res.json();
  },

  /**
   * Kiểm tra tình trạng chỗ trống 4 khung giờ khám theo ngày
   */
  async getSlotAvailability(date) {
    const url = date 
      ? `${API_BASE_URL}/appointments/slot-availability?date=${encodeURIComponent(date)}`
      : `${API_BASE_URL}/appointments/slot-availability`;
    const res = await fetch(url, { headers: getAuthHeaders() });
    if (!res.ok) throw new Error('Không thể kiểm tra tình trạng chỗ trống khung giờ');
    return await res.json();
  },

  /**
   * Khách hàng tạo lịch hẹn mới tại Bệnh viện PawDerm
   */
  async createAppointment(appointmentData) {
    const res = await fetch(`${API_BASE_URL}/appointments`, {
      method: 'POST',
      headers: getAuthHeaders({ 'Content-Type': 'application/json' }),
      body: JSON.stringify(appointmentData)
    });
    if (!res.ok) {
      const err = await res.json().catch(() => ({}));
      throw new Error(err.detail || 'Lỗi khi đặt lịch khám');
    }
    return await res.json();
  },

  /**
   * Kiểm tra trạng thái thanh toán thời gian thực và thời gian đếm ngược của mã QR
   */
  async getPaymentStatus(appointmentId) {
    const res = await fetch(`${API_BASE_URL}/appointments/${appointmentId}/payment-status`, {
      headers: getAuthHeaders()
    });
    if (!res.ok) {
      const err = await res.json().catch(() => ({}));
      throw new Error(err.detail || 'Không thể kiểm tra trạng thái thanh toán');
    }
    return await res.json();
  },

  /**
   * Tạo lại mã QR mới và gia hạn thêm 10 phút khi mã cũ hết hạn
   */
  async regeneratePaymentQr(appointmentId) {
    const res = await fetch(`${API_BASE_URL}/appointments/${appointmentId}/regenerate-qr`, {
      method: 'POST',
      headers: getAuthHeaders()
    });
    if (!res.ok) {
      const err = await res.json().catch(() => ({}));
      throw new Error(err.detail || 'Không thể tạo lại mã QR mới');
    }
    return await res.json();
  },

  /**
   * Quản trị viên xóa một giao dịch / lịch hẹn VietQR
   */
  async deleteAdminTransaction(appointmentId) {
    const res = await fetch(`${API_BASE_URL}/appointments/admin/transactions/${encodeURIComponent(appointmentId)}`, {
      method: 'DELETE',
      headers: getAuthHeaders()
    });
    if (!res.ok) {
      const err = await res.json().catch(() => ({}));
      throw new Error(err.detail || 'Không thể xóa giao dịch');
    }
    return await res.json();
  },

  /**
   * Admin xác nhận thanh toán THỦ CÔNG (bắt buộc lý do: cash | wrong_memo | not_received)
   */
  async confirmPaymentManual(appointmentId, reason, note = '') {
    const res = await fetch(`${API_BASE_URL}/appointments/${encodeURIComponent(appointmentId)}/confirm-payment`, {
      method: 'POST',
      headers: getAuthHeaders({ 'Content-Type': 'application/json' }),
      body: JSON.stringify({ reason, note })
    });
    if (!res.ok) {
      const err = await res.json().catch(() => ({}));
      throw new Error(err.detail || 'Không thể xác nhận thanh toán');
    }
    return await res.json();
  },

  /**
   * Các khoản chuyển khoản SePay chưa ghép được vào lịch hẹn nào
   */
  async getUnmatchedPayments() {
    const res = await fetch(`${API_BASE_URL}/appointments/admin/unmatched-payments`, { headers: getAuthHeaders() });
    if (!res.ok) {
      const err = await res.json().catch(() => ({}));
      throw new Error(err.detail || 'Không tải được danh sách chuyển khoản chưa khớp');
    }
    return await res.json();
  },

  async assignUnmatchedPayment(paymentId, appointmentId) {
    const res = await fetch(`${API_BASE_URL}/appointments/admin/unmatched-payments/${encodeURIComponent(paymentId)}/assign`, {
      method: 'POST',
      headers: getAuthHeaders({ 'Content-Type': 'application/json' }),
      body: JSON.stringify({ appointment_id: appointmentId })
    });
    if (!res.ok) {
      const err = await res.json().catch(() => ({}));
      throw new Error(err.detail || 'Không gán được khoản chuyển khoản');
    }
    return await res.json();
  },

  async ignoreUnmatchedPayment(paymentId) {
    const res = await fetch(`${API_BASE_URL}/appointments/admin/unmatched-payments/${encodeURIComponent(paymentId)}/ignore`, {
      method: 'POST',
      headers: getAuthHeaders()
    });
    if (!res.ok) {
      const err = await res.json().catch(() => ({}));
      throw new Error(err.detail || 'Không bỏ qua được khoản chuyển khoản');
    }
    return await res.json();
  },

  /**
   * Kích hoạt mô phỏng thanh toán thành công (dành cho Demo Thuyết minh Hội đồng)
   */
  async simulatePayment(appointmentId) {
    const res = await fetch(`${API_BASE_URL}/appointments/${appointmentId}/simulate-payment`, {
      method: 'POST',
      headers: getAuthHeaders()
    });
    if (!res.ok) {
      const err = await res.json().catch(() => ({}));
      throw new Error(err.detail || 'Không thể kích hoạt thanh toán mô phỏng');
    }
    return await res.json();
  },

  /**
   * Quản trị viên (Admin) xem danh sách giao dịch VietQR và thống kê doanh thu
   */
  async getAdminTransactions() {
    const res = await fetch(`${API_BASE_URL}/appointments/admin/transactions`, {
      headers: getAuthHeaders()
    });
    if (!res.ok) {
      const err = await res.json().catch(() => ({}));
      throw new Error(err.detail || 'Không thể tải danh sách giao dịch viện');
    }
    return await res.json();
  },

  /**
   * Bác sĩ mở hồ sơ phòng khám: phiếu hẹn + ảnh AI + hồ sơ thú cưng + lịch sử ảnh AI + tiền sử khám
   */
  async getDoctorAppointmentDetail(appointmentId) {
    const res = await fetch(`${API_BASE_URL}/appointments/doctor/${encodeURIComponent(appointmentId)}/detail`, {
      headers: getAuthHeaders()
    });
    if (!res.ok) {
      const err = await res.json().catch(() => ({}));
      throw new Error(err.detail || 'Không thể tải hồ sơ ca khám');
    }
    return await res.json();
  },

  /**
   * Bác sĩ lưu hồ sơ khám (finalize = true để hoàn tất ca khám)
   */
  async saveExam(appointmentId, examData) {
    const res = await fetch(`${API_BASE_URL}/appointments/${encodeURIComponent(appointmentId)}/exam`, {
      method: 'PUT',
      headers: getAuthHeaders({ 'Content-Type': 'application/json' }),
      body: JSON.stringify(examData)
    });
    if (!res.ok) {
      const err = await res.json().catch(() => ({}));
      throw new Error(err.detail || 'Lỗi khi lưu hồ sơ khám');
    }
    return await res.json();
  },

  /**
   * Bác sĩ thực hiện khám sơ bộ & dự đoán bệnh
   */
  async submitPreDiagnosis(appointmentId, preDiagData) {
    const res = await fetch(`${API_BASE_URL}/appointments/${appointmentId}/pre-diagnose`, {
      method: 'PUT',
      headers: getAuthHeaders({ 'Content-Type': 'application/json' }),
      body: JSON.stringify(preDiagData)
    });
    if (!res.ok) {
      const err = await res.json().catch(() => ({}));
      throw new Error(err.detail || 'Lỗi khi lưu kết quả khám sơ bộ');
    }
    return await res.json();
  },

  /**
   * Cập nhật trạng thái lịch hẹn (confirmed | completed | cancelled)
   */
  async updateStatus(appointmentId, status) {
    const res = await fetch(`${API_BASE_URL}/appointments/${appointmentId}/status`, {
      method: 'PUT',
      headers: getAuthHeaders({ 'Content-Type': 'application/json' }),
      body: JSON.stringify({ status })
    });
    if (!res.ok) {
      const err = await res.json().catch(() => ({}));
      throw new Error(err.detail || 'Lỗi khi cập nhật trạng thái');
    }
    return await res.json();
  }
};
