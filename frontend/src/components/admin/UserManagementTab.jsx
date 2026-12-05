import React, { useState } from 'react';
import { CheckCircle, Lock, Unlock, UserPlus, Edit2, Search, Shield, X, Mail, Send, AlertCircle } from 'lucide-react';
import { adminService } from '../../services/adminService';
import '../../styles/adminPortal.css';

export default function UserManagementTab({
  usersList = [],
  filteredUsers = [],
  userRoleFilter,
  setUserRoleFilter,
  handleApproveDoctor,
  handleToggleUserStatus,
  handleCreateUser,
  handleUpdateUser
}) {
  const [searchTerm, setSearchTerm] = useState('');
  const [showCreateModal, setShowCreateModal] = useState(false);
  const [editingUser, setEditingUser] = useState(null);
  const [submitting, setSubmitting] = useState(false);

  const [formData, setFormData] = useState({
    username: '',
    password: '',
    full_name: '',
    phone: '',
    email: '',
    role: 'doctor',
    status: 'active',
    send_email: true,
    specialty: 'Da liễu và Ký sinh trùng thú y',
    clinic_name: 'Bệnh viện Thú Y PawDerm Đà Nẵng'
  });

  // State gửi email cho bác sĩ
  const [showEmailModal, setShowEmailModal] = useState(false);
  const [emailTargetDoctor, setEmailTargetDoctor] = useState(null);
  const [emailFormData, setEmailFormData] = useState({
    template_type: 'custom',
    subject: '',
    message: '',
    password: ''
  });
  const [sendingEmail, setSendingEmail] = useState(false);
  const [emailStatus, setEmailStatus] = useState({ type: '', text: '' });

  const openEmailModal = (doctor) => {
    setEmailTargetDoctor(doctor);
    setEmailStatus({ type: '', text: '' });
    const docName = doctor.full_name || doctor.username;
    setEmailFormData({
      template_type: 'custom',
      subject: `[PawDerm AI] Thông báo phân công hội chẩn y khoa tới BS. ${docName}`,
      message: `Kính gửi Bác sĩ ${docName},\n\nBan quản trị PawDerm AI xin thông báo: hiện tại hệ thống có ca bệnh da liễu mới cần Bác sĩ tham gia đánh giá và hội chẩn trên Cổng bác sĩ.\n\nBác sĩ vui lòng đăng nhập vào hệ thống để tiếp nhận ca bệnh.\n\nTrân trọng,\nBan quản trị PawDerm AI`,
      password: ''
    });
    setShowEmailModal(true);
  };

  const handleTemplateChange = (tpl) => {
    if (!emailTargetDoctor) return;
    const docName = emailTargetDoctor.full_name || emailTargetDoctor.username;
    if (tpl === 'credentials') {
      setEmailFormData({
        template_type: 'credentials',
        subject: `🩺 [PawDerm AI] Thông báo cấp / khôi phục tài khoản Bác sĩ: ${docName}`,
        message: '',
        password: 'PawDerm@2026'
      });
    } else if (tpl === 'review_request') {
      setEmailFormData({
        template_type: 'custom',
        subject: `🐾 [PawDerm AI] Yêu cầu hội chẩn ca bệnh da liễu mới - BS. ${docName}`,
        message: `Kính gửi Bác sĩ ${docName},\n\nHệ thống vừa ghi nhận ca bệnh da liễu mới có mức độ ưu tiên cao từ khách hàng. Kính mời Bác sĩ truy cập vào mục "Danh sách chờ duyệt" trên Cổng bác sĩ để đánh giá hình ảnh và đưa ra phác đồ điều trị phù hợp.\n\nThời hạn hoàn tất hội chẩn dự kiến: trong vòng 24 giờ.\n\nTrân trọng cảm ơn Bác sĩ!`,
        password: ''
      });
    } else if (tpl === 'schedule') {
      setEmailFormData({
        template_type: 'custom',
        subject: `📅 [PawDerm AI] Thông báo lịch trực và phân công phòng khám - BS. ${docName}`,
        message: `Kính gửi Bác sĩ ${docName},\n\nBan quản trị xin gửi thông báo phân công lịch trực hội chẩn tuần này của Bác sĩ tại ${emailTargetDoctor.clinic_name || 'Bệnh viện Thú Y PawDerm Đà Nẵng'}.\n\nChuyên khoa phụ trách: ${emailTargetDoctor.specialty || 'Da liễu và Ký sinh trùng thú y'}.\n\nNếu cần thay đổi lịch trực, Quý Bác sĩ vui lòng phản hồi lại email này trước 12h.\n\nTrân trọng!`,
        password: ''
      });
    } else {
      setEmailFormData({
        template_type: 'custom',
        subject: `[PawDerm AI] Thông báo từ Quản trị viên tới BS. ${docName}`,
        message: '',
        password: ''
      });
    }
  };

  const handleSendDoctorEmail = async (e) => {
    e.preventDefault();
    if (!emailTargetDoctor?.email) {
      alert('Bác sĩ này chưa có địa chỉ email hợp lệ!');
      return;
    }
    setSendingEmail(true);
    setEmailStatus({ type: '', text: '' });
    try {
      const payload = {
        email: emailTargetDoctor.email,
        doctor_name: emailTargetDoctor.full_name || emailTargetDoctor.username,
        username: emailTargetDoctor.username,
        password: emailFormData.password,
        specialty: emailTargetDoctor.specialty || '',
        clinic_name: emailTargetDoctor.clinic_name || '',
        subject: emailFormData.subject,
        message: emailFormData.message,
        template_type: emailFormData.template_type
      };
      const res = await adminService.sendEmailToDoctor(payload);
      setEmailStatus({
        type: 'success',
        text: `✅ ${res.message || 'Đã gửi email thành công cho Bác sĩ!'}`
      });
      setTimeout(() => {
        setShowEmailModal(false);
      }, 1600);
    } catch (err) {
      setEmailStatus({
        type: 'error',
        text: `❌ ${err.message || 'Lỗi khi gửi email tới Bác sĩ'}`
      });
    } finally {
      setSendingEmail(false);
    }
  };

  const openCreateModal = (defaultRole = 'doctor') => {
    setEditingUser(null);
    setFormData({
      username: '',
      password: '',
      full_name: '',
      phone: '',
      email: '',
      role: defaultRole,
      status: 'active',
      send_email: defaultRole === 'doctor',
      specialty: defaultRole === 'doctor' ? 'Da liễu và Ký sinh trùng thú y' : '',
      clinic_name: defaultRole === 'doctor' ? 'Bệnh viện Thú Y PawDerm Đà Nẵng' : ''
    });
    setShowCreateModal(true);
  };

  const openEditModal = (u) => {
    setEditingUser(u);
    setFormData({
      username: u.username || '',
      password: '',
      full_name: u.full_name || '',
      phone: u.phone || '',
      email: u.email || '',
      role: u.role || 'customer',
      status: u.status || 'active',
      specialty: u.specialty || 'Da liễu và Ký sinh trùng thú y',
      clinic_name: u.clinic_name || 'Bệnh viện Thú Y PawDerm Đà Nẵng'
    });
    setShowCreateModal(true);
  };

  const onSubmitForm = async (e) => {
    e.preventDefault();
    setSubmitting(true);
    try {
      if (editingUser) {
        if (handleUpdateUser) {
          await handleUpdateUser(editingUser.id, formData);
        }
      } else {
        if (handleCreateUser) {
          await handleCreateUser(formData);
        }
      }
      setShowCreateModal(false);
    } catch (err) {
      alert('Lỗi: ' + err.message);
    } finally {
      setSubmitting(false);
    }
  };

  const displayedUsers = filteredUsers.filter((u) => {
    if (!searchTerm.trim()) return true;
    const q = searchTerm.toLowerCase().trim();
    return (
      u.username?.toLowerCase().includes(q) ||
      u.full_name?.toLowerCase().includes(q) ||
      u.phone?.toLowerCase().includes(q) ||
      u.email?.toLowerCase().includes(q) ||
      u.clinic_name?.toLowerCase().includes(q)
    );
  });

  const totalCount = usersList.length || filteredUsers.length;
  const doctorCount = (usersList.length ? usersList : filteredUsers).filter(u => u.role === 'doctor').length;
  const customerCount = (usersList.length ? usersList : filteredUsers).filter(u => u.role === 'customer').length;
  const adminCount = (usersList.length ? usersList : filteredUsers).filter(u => u.role === 'admin').length;

  return (
    <div className="card users-mgmt-section">
      {/* HEADER & NÚT CẤP TÀI KHOẢN BÁC SĨ */}
      <div className="card-header flex-between flex-wrap gap-3">
        <div>
          <h2>Quản lý tài khoản</h2>
          <p className="card-subtitle">
            Cấp mới tài khoản Bác sĩ chuyên khoa, phân quyền vai trò và khóa/mở khóa người dùng ({totalCount} tài khoản: {customerCount} Khách hàng · {doctorCount} Bác sĩ · {adminCount} Admin)
          </p>
        </div>

        <button
          type="button"
          className="btn-primary-gradient adm-usr-flex-row-1"
          onClick={() => openCreateModal('doctor')}
        >
          <UserPlus size={16} />
          <span>Cấp tài khoản mới</span>
        </button>
      </div>

      {/* THANH LỌC VAI TRÒ & TÌM KIẾM */}
      <div className="flex-between flex-wrap gap-2 mt-3 mb-3">
        <div className="adm-usr-flex-row-2">
          <button
            type="button"
            className={`btn-filter-pill ${userRoleFilter === 'all' ? 'active' : ''}`}
            onClick={() => setUserRoleFilter('all')}
          >
            Tất cả ({totalCount})
          </button>
          <button
            type="button"
            className={`btn-filter-pill ${userRoleFilter === 'customer' ? 'active' : ''}`}
            onClick={() => setUserRoleFilter('customer')}
          >
            🐾 Khách hàng ({customerCount})
          </button>
          <button
            type="button"
            className={`btn-filter-pill ${userRoleFilter === 'doctor' ? 'active' : ''}`}
            onClick={() => setUserRoleFilter('doctor')}
          >
            🩺 Bác sĩ thú y ({doctorCount})
          </button>
          <button
            type="button"
            className={`btn-filter-pill ${userRoleFilter === 'admin' ? 'active' : ''}`}
            onClick={() => setUserRoleFilter('admin')}
          >
            🛡️ Quản trị viên ({adminCount})
          </button>
        </div>

        <div className="adm-usr-block-1">
          <Search
            size={14}
            className="adm-usr-pos-layer-1"
          />
          <input
            type="text"
            className="clean-input-pill adm-usr-text-1"
            placeholder="Tìm theo username, họ tên, SĐT, email..."
            value={searchTerm}
            onChange={(e) => setSearchTerm(e.target.value)}
           
          />
        </div>
      </div>

      {/* BẢNG DANH SÁCH NGƯỜI DÙNG */}
      <div className="table-wrapper mt-2">
        <table className="custom-table user-table">
          <thead>
            <tr>
              <th>Tài khoản</th>
              <th>Họ tên và liên hệ</th>
              <th>Vai trò</th>
              <th>Đơn vị / chuyên khoa</th>
              <th>Trạng thái</th>
              <th>Thao tác</th>
            </tr>
          </thead>
          <tbody>
            {displayedUsers.map(u => (
              <tr key={u.id}>
                <td>
                  <strong>@{u.username}</strong>
                </td>
                <td>
                  <div><strong>{u.full_name || 'Người dùng'}</strong></div>
                  <span className="text-muted small">{u.phone || 'Chưa cập nhật SĐT'} • {u.email}</span>
                </td>
                <td>
                  {u.role === 'admin' ? (
                    <span className="badge-role admin">Quản trị viên</span>
                  ) : u.role === 'doctor' ? (
                    <span className="badge-role doctor">Bác sĩ thú y</span>
                  ) : (
                    <span className="badge-role customer">Khách hàng</span>
                  )}
                </td>
                <td>
                  {u.role === 'doctor' ? (
                    <div>
                      <strong>{u.clinic_name || 'Bệnh viện Thú Y PawDerm Đà Nẵng'}</strong>
                      <div className="text-muted small">{u.specialty || 'Da liễu và Ký sinh trùng thú y'}</div>
                    </div>
                  ) : u.role === 'admin' ? (
                    <span className="text-muted">Ban quản trị hệ thống</span>
                  ) : (
                    <span className="text-muted">Chủ nuôi thú cưng</span>
                  )}
                </td>
                <td>
                  {u.status === 'locked' ? (
                    <span className="badge-danger">Đã khóa</span>
                  ) : u.status === 'pending_approval' ? (
                    <span className="badge-warning">Chờ duyệt</span>
                  ) : (
                    <span className="badge-success">Đang hoạt động</span>
                  )}
                </td>
                <td>
                  {/* Thứ tự cố định: Sửa -> Khóa/Mở khóa -> nút riêng của bác sĩ, để các cột nút thẳng hàng giữa các dòng */}
                  <div className="table-actions user-actions">
                    <button
                      type="button"
                      className="btn-sm adm-usr-flex-row-3"
                      onClick={() => openEditModal(u)}
                     
                      title="Chỉnh sửa vai trò và thông tin"
                    >
                      <Edit2 size={13} /> Sửa
                    </button>

                    {u.role !== 'admin' && (
                      <button 
                        className={`btn-sm ${u.status === 'locked' ? 'btn-unlock' : 'btn-lock'}`}
                        onClick={() => handleToggleUserStatus(u)}
                      >
                        {u.status === 'locked' ? (
                          <><Unlock size={14} /> Mở khóa</>
                        ) : (
                          <><Lock size={14} /> Khóa TK</>
                        )}
                      </button>
                    )}

                    {u.role === 'doctor' && (
                      <button
                        type="button"
                        className="btn-sm btn-email-doc"
                        onClick={() => openEmailModal(u)}
                        title={`Gửi email trực tiếp cho BS. ${u.full_name || u.username}`}
                      >
                        <Mail size={13} /> Email
                      </button>
                    )}

                    {u.role === 'doctor' && u.status === 'pending_approval' && (
                      <button 
                        className="btn-sm btn-approve-doc"
                        onClick={() => handleApproveDoctor(u)}
                      >
                        <CheckCircle size={14} /> Duyệt
                      </button>
                    )}
                  </div>
                </td>
              </tr>
            ))}
          </tbody>
        </table>
      </div>

      {/* MODAL CẤP MỚI / CHỈNH SỬA TÀI KHOẢN */}
      {showCreateModal && (
        <div
          className="modal-overlay adm-usr-flex-between-1"
         
          onClick={(e) => {
            if (e.target === e.currentTarget) setShowCreateModal(false);
          }}
        >
          <div
            className="card animate-scaleUp adm-usr-card-box-1"
          >
            <div className="flex-between mb-3">
              <h3 className="adm-usr-text-2">
                {editingUser ? `✏️ Cập nhật tài khoản @${editingUser.username}` : '➕ Cấp tài khoản mới'}
              </h3>
              <button
                type="button"
                className="btn-close"
                onClick={() => setShowCreateModal(false)}
              >
                <X size={18} />
              </button>
            </div>

            <form onSubmit={onSubmitForm}>
              <div className="form-row-2 mb-3">
                <div className="form-group">
                  <label className="input-label">Tên đăng nhập (*):</label>
                  <input
                    type="text"
                    className="custom-input"
                    placeholder="Ví dụ: bacsi_minh"
                    value={formData.username}
                    onChange={(e) => setFormData({ ...formData, username: e.target.value })}
                    disabled={!!editingUser}
                    required
                  />
                </div>

                <div className="form-group">
                  <label className="input-label">
                    {editingUser ? 'Mật khẩu mới (để trống nếu giữ nguyên):' : 'Mật khẩu khởi tạo (*):'}
                  </label>
                  <input
                    type="password"
                    className="custom-input"
                    placeholder={editingUser ? '••••••••' : 'Nhập mật khẩu cấp phát...'}
                    value={formData.password}
                    onChange={(e) => setFormData({ ...formData, password: e.target.value })}
                    required={!editingUser}
                  />
                </div>
              </div>

              <div className="form-row-2 mb-3">
                <div className="form-group">
                  <label className="input-label">Họ và tên đầy đủ (*):</label>
                  <input
                    type="text"
                    className="custom-input"
                    placeholder="BS. CKI Trần Văn Minh"
                    value={formData.full_name}
                    onChange={(e) => setFormData({ ...formData, full_name: e.target.value })}
                    required
                  />
                </div>

                <div className="form-group">
                  <label className="input-label">Vai trò phân quyền (*):</label>
                  <select
                    className="custom-select"
                    value={formData.role}
                    onChange={(e) => setFormData({ ...formData, role: e.target.value })}
                  >
                    <option value="doctor">🩺 Bác sĩ thú y</option>
                    <option value="customer">🐾 Khách hàng (chủ nuôi)</option>
                    <option value="admin">🛡️ Quản trị viên</option>
                  </select>
                </div>
              </div>

              <div className="form-row-2 mb-3">
                <div className="form-group">
                  <label className="input-label">Số điện thoại:</label>
                  <input
                    type="text"
                    className="custom-input"
                    placeholder="0905123456"
                    value={formData.phone}
                    onChange={(e) => setFormData({ ...formData, phone: e.target.value })}
                  />
                </div>

                <div className="form-group">
                  <label className="input-label">Địa chỉ Email:</label>
                  <input
                    type="email"
                    className="custom-input"
                    placeholder="bs.minh@pawderm.vn"
                    value={formData.email}
                    onChange={(e) => setFormData({ ...formData, email: e.target.value })}
                  />
                </div>
              </div>

              {formData.role === 'doctor' && (
                <div className="form-row-2 mb-3">
                  <div className="form-group">
                    <label className="input-label">Chuyên khoa phụ trách:</label>
                    <input
                      type="text"
                      className="custom-input"
                      placeholder="Da liễu và Ký sinh trùng thú y"
                      value={formData.specialty}
                      onChange={(e) => setFormData({ ...formData, specialty: e.target.value })}
                    />
                  </div>

                  <div className="form-group">
                    <label className="input-label">Đơn vị / Bệnh viện công tác:</label>
                    <input
                      type="text"
                      className="custom-input"
                      placeholder="Bệnh viện Thú Y PawDerm Đà Nẵng"
                      value={formData.clinic_name}
                      onChange={(e) => setFormData({ ...formData, clinic_name: e.target.value })}
                    />
                  </div>
                </div>
              )}

              {!editingUser && formData.role === 'doctor' && (
                <div className="mb-3" style={{ background: '#fff7ed', padding: '12px 16px', borderRadius: '8px', border: '1px solid #fed7aa' }}>
                  <label style={{ display: 'flex', alignItems: 'center', gap: '8px', cursor: 'pointer', margin: 0, fontWeight: 600, color: '#9a3412', fontSize: '13px' }}>
                    <input
                      type="checkbox"
                      checked={formData.send_email || false}
                      onChange={(e) => setFormData({ ...formData, send_email: e.target.checked })}
                      style={{ width: '18px', height: '18px', accentColor: '#ea580c' }}
                    />
                    <span>✉️ Tự động gửi thông tin tài khoản và mật khẩu qua Email cho Bác sĩ</span>
                  </label>
                  <small style={{ display: 'block', color: '#7c2d12', marginTop: '4px', fontSize: '12px', paddingLeft: '26px' }}>
                    (Hệ thống sẽ gửi email chứa username, mật khẩu và link truy cập cổng bác sĩ tới địa chỉ email ở trên)
                  </small>
                </div>
              )}

              <div className="modal-actions mt-4">
                <button
                  type="button"
                  className="btn-outline-action"
                  onClick={() => setShowCreateModal(false)}
                >
                  Hủy
                </button>
                <button
                  type="submit"
                  className="btn-primary-gradient"
                  disabled={submitting}
                >
                  {submitting ? 'Đang lưu...' : editingUser ? 'Lưu cập nhật' : 'Cấp tài khoản'}
                </button>
              </div>
            </form>
          </div>
        </div>
      )}

      {/* MODAL GỬI EMAIL TRỰC TIẾP CHO BÁC SĨ */}
      {showEmailModal && emailTargetDoctor && (
        <div
          className="modal-overlay adm-usr-flex-between-1"
          onClick={(e) => {
            if (e.target === e.currentTarget && !sendingEmail) setShowEmailModal(false);
          }}
        >
          <div className="card animate-scaleUp adm-usr-card-box-1" style={{ maxWidth: '580px', width: '100%' }}>
            <div className="flex-between mb-3">
              <h3 className="adm-usr-text-2" style={{ display: 'flex', alignItems: 'center', gap: '8px' }}>
                <Mail size={20} className="text-orange" />
                <span>Gửi email cho bác sĩ</span>
              </h3>
              <button
                type="button"
                className="btn-close"
                onClick={() => setShowEmailModal(false)}
                disabled={sendingEmail}
              >
                <X size={18} />
              </button>
            </div>

            <div style={{ background: '#f8fafc', padding: '10px 14px', borderRadius: '8px', marginBottom: '16px', border: '1px solid #e2e8f0', fontSize: '13px' }}>
              <div><strong>Người nhận:</strong> BS. {emailTargetDoctor.full_name || emailTargetDoctor.username} (<code>@{emailTargetDoctor.username}</code>)</div>
              <div><strong>Địa chỉ Email:</strong> <span style={{ color: '#0284c7', fontWeight: 600 }}>{emailTargetDoctor.email || '(Chưa có email - vui lòng cập nhật trước)'}</span></div>
              {emailTargetDoctor.clinic_name && <div><strong>Đơn vị:</strong> {emailTargetDoctor.clinic_name}</div>}
            </div>

            {emailStatus.text && (
              <div className={`auth-alert-message ${emailStatus.type} mb-3`}>
                <AlertCircle size={16} />
                <span>{emailStatus.text}</span>
              </div>
            )}

            <form onSubmit={handleSendDoctorEmail}>
              <div className="form-group mb-3">
                <label className="input-label">Chọn mẫu thư nhanh:</label>
                <select
                  className="custom-select"
                  value={emailFormData.template_type}
                  onChange={(e) => handleTemplateChange(e.target.value)}
                  disabled={sendingEmail}
                >
                  <option value="custom">✏️ Soạn thư thông báo tùy chỉnh</option>
                  <option value="credentials">🔑 Cấp lại / Gửi thông tin tài khoản và mật khẩu</option>
                  <option value="review_request">🐾 Yêu cầu tham gia hội chẩn ca bệnh mới</option>
                  <option value="schedule">📅 Thông báo phân công lịch trực phòng khám</option>
                </select>
              </div>

              {emailFormData.template_type === 'credentials' ? (
                <div className="form-group mb-3">
                  <label className="input-label">Mật khẩu khởi tạo gửi cho Bác sĩ (*):</label>
                  <input
                    type="text"
                    className="custom-input"
                    placeholder="Nhập mật khẩu cấp cho bác sĩ..."
                    value={emailFormData.password}
                    onChange={(e) => setEmailFormData({ ...emailFormData, password: e.target.value })}
                    required
                    disabled={sendingEmail}
                  />
                  <small className="text-muted" style={{ display: 'block', marginTop: '4px' }}>
                    Email sẽ chứa: Tên đăng nhập (@{emailTargetDoctor.username}), Mật khẩu trên, Chuyên khoa và link Cổng Bác sĩ.
                  </small>
                </div>
              ) : (
                <>
                  <div className="form-group mb-3">
                    <label className="input-label">Tiêu đề thư (*):</label>
                    <input
                      type="text"
                      className="custom-input"
                      value={emailFormData.subject}
                      onChange={(e) => setEmailFormData({ ...emailFormData, subject: e.target.value })}
                      required
                      disabled={sendingEmail}
                    />
                  </div>

                  <div className="form-group mb-3">
                    <label className="input-label">Nội dung thư thông báo (*):</label>
                    <textarea
                      className="custom-input"
                      rows={6}
                      value={emailFormData.message}
                      onChange={(e) => setEmailFormData({ ...emailFormData, message: e.target.value })}
                      required
                      disabled={sendingEmail}
                      style={{ resize: 'vertical', fontFamily: 'inherit', lineHeight: 1.5 }}
                    />
                  </div>
                </>
              )}

              <div className="modal-actions mt-4">
                <button
                  type="button"
                  className="btn-outline-action"
                  onClick={() => setShowEmailModal(false)}
                  disabled={sendingEmail}
                >
                  Đóng
                </button>
                <button
                  type="submit"
                  className="btn-primary-gradient"
                  disabled={sendingEmail || !emailTargetDoctor.email}
                  style={{ display: 'inline-flex', alignItems: 'center', gap: '6px' }}
                >
                  <Send size={15} />
                  <span>{sendingEmail ? 'Đang gửi email...' : 'Gửi email'}</span>
                </button>
              </div>
            </form>
          </div>
        </div>
      )}
    </div>
  );
}
