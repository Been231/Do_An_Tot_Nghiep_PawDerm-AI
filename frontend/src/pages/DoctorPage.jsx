import React, { useState, useEffect } from 'react';
import { ShieldAlert, CalendarCheck, Sparkles, Stethoscope, Building2, UserCog } from 'lucide-react';
import { doctorService } from '../services/doctorService';
import { authService } from '../services/authService';

import DoctorReviewQueue from '../components/doctor/DoctorReviewQueue';
import DoctorCaseDetail, { COMMON_DISEASES_OPTIONS } from '../components/doctor/DoctorCaseDetail';
import DoctorProfileModal from '../components/doctor/DoctorProfileModal';
import DoctorAppointmentQueue from '../components/doctor/DoctorAppointmentQueue';
import '../styles/doctorPortal.css';
import '../styles/adminPortal.css';

export default function DoctorPage({ currentUser, onProfileUpdated }) {
  const DOCTOR_TAB_URLS = {
    appointments: '/doctor/appointments',
    review_queue: '/doctor/reviews'
  };
  const [doctorActiveTab, setDoctorActiveTab] = useState(() => {
    const p = window.location.pathname.replace(/\/+$/, '');
    return p === '/doctor/appointments' ? 'appointments' : 'review_queue';
  }); // 'review_queue' | 'appointments'

  useEffect(() => {
    const targetUrl = DOCTOR_TAB_URLS[doctorActiveTab] || '/doctor/appointments';
    if (window.location.pathname !== targetUrl) {
      window.history.pushState(null, '', targetUrl);
    }
  }, [doctorActiveTab]);
  const [queue, setQueue] = useState([]);
  const [stats, setStats] = useState({ total_reviewed: 0, agreed_count: 0, corrected_count: 0, agreement_rate: 100 });
  const [loading, setLoading] = useState(false);
  const [selectedCase, setSelectedCase] = useState(null);

  // Form sửa lại kết quả (Re-labeling)
  const [isEditing, setIsEditing] = useState(false);
  const [correctedDisease, setCorrectedDisease] = useState(COMMON_DISEASES_OPTIONS[0]);
  const [doctorNotes, setDoctorNotes] = useState('');
  const [submittingReview, setSubmittingReview] = useState(false);

  // Form cập nhật hồ sơ bác sĩ
  const [showProfileEdit, setShowProfileEdit] = useState(false);
  const [clinicName, setClinicName] = useState(currentUser?.clinic_name || 'Bệnh viện Thú Y PawCare TP.HCM');
  const [specialty, setSpecialty] = useState(currentUser?.specialty || 'Chuyên khoa Da liễu & Ký sinh trùng thú nhỏ');
  const [updatingProfile, setUpdatingProfile] = useState(false);

  useEffect(() => {
    loadQueue();
    loadStats();
  }, []);

  const loadQueue = async (activeId = null) => {
    setLoading(true);
    try {
      const data = await doctorService.getDoctorQueue();
      setQueue(data || []);
      if (data && data.length > 0) {
        const targetId = activeId || selectedCase?.id;
        const fresh = targetId ? data.find(d => String(d.id) === String(targetId)) : null;
        if (fresh) {
          setSelectedCase(fresh);
        } else if (!selectedCase) {
          setSelectedCase(data[0]);
        }
      }
    } catch (e) {
      console.warn('Lỗi tải hàng đợi bác sĩ:', e);
    } finally {
      setLoading(false);
    }
  };

  const loadStats = async () => {
    try {
      const s = await doctorService.getDoctorStats(currentUser?.id);
      setStats(s);
    } catch (e) {
      console.warn(e);
    }
  };

  const handleAgreeWithAI = async () => {
    if (!selectedCase) return;
    setSubmittingReview(true);
    const targetId = selectedCase.id;
    try {
      await doctorService.submitDoctorReview({
        record_id: targetId,
        doctor_id: currentUser?.id,
        doctor_name: currentUser?.full_name || 'BS. Thú Y',
        review_status: 'agreed',
        corrected_disease: '',
        notes: 'Bác sĩ đã kiểm tra ảnh và đồng ý với nhận định của mô hình AI.'
      });
      alert('✅ Đã xác nhận đồng ý với chẩn đoán của AI!');
      setSelectedCase(prev => prev ? ({
        ...prev,
        review_status: 'agreed',
        doctor_name: currentUser?.full_name || 'BS. Thú Y',
        doctor_notes: 'Đã xác nhận chính xác.'
      }) : null);
      loadStats();
      await loadQueue(targetId);
    } catch (e) {
      alert('Lỗi: ' + e.message);
    } finally {
      setSubmittingReview(false);
    }
  };

  const handleSaveCorrection = async (e) => {
    e.preventDefault();
    if (!selectedCase) return;
    setSubmittingReview(true);
    const targetId = selectedCase.id;
    try {
      await doctorService.submitDoctorReview({
        record_id: targetId,
        doctor_id: currentUser?.id,
        doctor_name: currentUser?.full_name || 'BS. Thú Y',
        review_status: 'corrected',
        corrected_disease: correctedDisease,
        notes: doctorNotes
      });
      alert(`✏️ Đã dán nhãn lại thành công: "${correctedDisease}". Dữ liệu này đã được lưu để phục vụ Retrain AI sau này!`);
      setSelectedCase(prev => prev ? ({
        ...prev,
        review_status: 'corrected',
        doctor_name: currentUser?.full_name || 'BS. Thú Y',
        doctor_corrected_disease: correctedDisease,
        doctor_notes: doctorNotes
      }) : null);
      setIsEditing(false);
      setDoctorNotes('');
      loadStats();
      await loadQueue(targetId);
    } catch (e) {
      alert('Lỗi: ' + e.message);
    } finally {
      setSubmittingReview(false);
    }
  };

  const handleUpdateDoctorProfile = async (e) => {
    e.preventDefault();
    setUpdatingProfile(true);
    try {
      await authService.updateProfile(currentUser?.id, {
        clinic_name: clinicName,
        specialty: specialty
      });
      alert('Cập nhật hồ sơ chuyên môn Bác sĩ thành công!');
      setShowProfileEdit(false);
      if (onProfileUpdated) {
        onProfileUpdated({ ...currentUser, clinic_name: clinicName, specialty });
      }
    } catch (e) {
      alert('Lỗi cập nhật: ' + e.message);
    } finally {
      setUpdatingProfile(false);
    }
  };

  return (
    <div className="portal-container doctor-portal admin-saas-shell">
      {/* Clinical-SaaS Left Sidebar (đồng bộ chuẩn phòng khám với Admin) */}
      <aside className="admin-saas-sidebar">
        <div className="admin-sidebar-brand">
          <div style={{ display: 'flex', alignItems: 'center', gap: '8px', marginBottom: '4px' }}>
            <Stethoscope size={17} color="#0F766E" />
            <div className="admin-sidebar-title" style={{ lineHeight: 1.3 }}>
              {currentUser?.full_name || 'Bác sĩ thú y'}
            </div>
          </div>
          <div className="admin-sidebar-sub" style={{ display: 'flex', alignItems: 'center', gap: '4px', marginTop: '4px' }}>
            <Building2 size={12} />
            <span>{currentUser?.clinic_name || clinicName}</span>
          </div>
          <div className="admin-sidebar-sub" style={{ marginTop: '2px', color: '#0F766E', fontWeight: 500 }}>
            {currentUser?.specialty || specialty}
          </div>
          <button
            type="button"
            className="btn-filter-pill"
            onClick={() => setShowProfileEdit(true)}
            style={{ marginTop: '10px', width: '100%', justifyContent: 'center', fontSize: '12px', padding: '6px 10px' }}
          >
            <UserCog size={13} />
            <span>Cập nhật hồ sơ</span>
          </button>
        </div>

        <nav className="admin-sidebar-nav" aria-label="Điều hướng bác sĩ">
          <button
            type="button"
            className={`admin-nav-item ${doctorActiveTab === 'review_queue' ? 'active' : ''}`}
            onClick={() => setDoctorActiveTab('review_queue')}
          >
            <Sparkles size={17} />
            <span style={{ flex: 1 }}>Thẩm định ảnh AI</span>
            <span style={{
              background: doctorActiveTab === 'review_queue' ? '#0F766E' : '#E2E8F0',
              color: doctorActiveTab === 'review_queue' ? '#FFFFFF' : '#334155',
              fontSize: '11px', fontWeight: 700, padding: '2px 7px', borderRadius: '999px'
            }}>
              {queue.length}
            </span>
          </button>
          <button
            type="button"
            className={`admin-nav-item ${doctorActiveTab === 'appointments' ? 'active' : ''}`}
            onClick={() => setDoctorActiveTab('appointments')}
          >
            <CalendarCheck size={17} />
            <span>Hàng đợi khám (STT)</span>
          </button>
        </nav>

        <div className="admin-sidebar-footer">
          <div className="admin-sidebar-role">Thống kê thẩm định AI</div>
          <div style={{ display: 'flex', justifyContent: 'space-between', marginTop: '6px', fontSize: '12.5px', color: '#334155' }}>
            <span>Đã duyệt:</span>
            <strong>{stats.total_reviewed || 0} ca</strong>
          </div>
          <div style={{ display: 'flex', justifyContent: 'space-between', marginTop: '3px', fontSize: '12.5px', color: '#0F766E' }}>
            <span>Đồng thuận AI:</span>
            <strong>{stats.agreement_rate ?? 100}%</strong>
          </div>
        </div>
      </aside>

      {/* Main Clinical Workspace */}
      <div className="admin-saas-main">
        {/* TAB 1: LỊCH HẸN & KHÁM SƠ BỘ THEO STT */}
        {doctorActiveTab === 'appointments' && (
          <DoctorAppointmentQueue currentUser={currentUser} />
        )}

        {/* TAB 2: THẨM ĐỊNH ẢNH AI */}
        {doctorActiveTab === 'review_queue' && (
          <>
            <div className="privacy-banner-strip mb-3" style={{ fontSize: '12.5px', padding: '10px 14px', borderRadius: '10px' }}>
              <ShieldAlert size={16} className="text-warning mr-2" style={{ flexShrink: 0 }} />
              <span>
                <strong>Bảo mật thông tin:</strong> Dữ liệu cá nhân của khách hàng đã được ẩn danh khi thẩm định ảnh AI. Bác sĩ chỉ xem hình ảnh tổn thương và xác nhận hoặc hiệu chỉnh nhãn bệnh.
              </span>
            </div>

            <div className="doctor-review-layout">
              <DoctorReviewQueue
                queue={queue}
                loading={loading}
                selectedCase={selectedCase}
                onSelectCase={(item) => {
                  setSelectedCase(item);
                  setIsEditing(false);
                }}
                onRefresh={loadQueue}
              />

              <DoctorCaseDetail
                selectedCase={selectedCase}
                currentUser={currentUser}
                isEditing={isEditing}
                setIsEditing={setIsEditing}
                correctedDisease={correctedDisease}
                setCorrectedDisease={setCorrectedDisease}
                doctorNotes={doctorNotes}
                setDoctorNotes={setDoctorNotes}
                submittingReview={submittingReview}
                handleAgreeWithAI={handleAgreeWithAI}
                handleSaveCorrection={handleSaveCorrection}
              />
            </div>
          </>
        )}
      </div>

      {/* MODAL CẬP NHẬT HỒ SƠ BÁC SĨ */}
      <DoctorProfileModal
        show={showProfileEdit}
        onClose={() => setShowProfileEdit(false)}
        onSubmit={handleUpdateDoctorProfile}
        clinicName={clinicName}
        setClinicName={setClinicName}
        specialty={specialty}
        setSpecialty={setSpecialty}
        updatingProfile={updatingProfile}
      />
    </div>
  );
}
