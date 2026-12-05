import React, { useState, useEffect } from 'react';
import { ShieldAlert, CalendarCheck, Stethoscope, Building2, UserCog, DoorOpen, Microscope } from 'lucide-react';
import { doctorService } from '../services/doctorService';
import { authService } from '../services/authService';

import DoctorReviewQueue from '../components/doctor/DoctorReviewQueue';
import DoctorCaseDetail, { COMMON_DISEASES_OPTIONS } from '../components/doctor/DoctorCaseDetail';
import DoctorProfileModal from '../components/doctor/DoctorProfileModal';
import DoctorAppointmentQueue from '../components/doctor/DoctorAppointmentQueue';
import DoctorExamRoom from '../components/doctor/DoctorExamRoom';
import '../styles/doctorPortal.css';
import '../styles/adminPortal.css';
import '../styles/doctorTypography.css';

export default function DoctorPage({ currentUser, onProfileUpdated }) {
  // 3 trang làm việc của Bác sĩ (URL sạch, hỗ trợ nút Back/Forward của trình duyệt)
  //   /doctor/appointments     Hàng đợi khám theo STT
  //   /doctor/exam/:id         Phòng khám (khám từng bước cho 1 bệnh nhân)
  //   /doctor/reviews          Chẩn đoán bác sĩ trên ảnh AI (dữ liệu học chủ động)
  const parseDoctorPath = () => {
    const p = window.location.pathname.replace(/\/+$/, '');
    const m = p.match(/^\/doctor\/exam(?:\/([^/]+))?$/);
    if (m) return { tab: 'exam', examId: m[1] ? decodeURIComponent(m[1]) : null };
    if (p === '/doctor/reviews') return { tab: 'review_queue', examId: null };
    return { tab: 'appointments', examId: null };
  };
  const [route, setRoute] = useState(parseDoctorPath);
  const doctorActiveTab = route.tab;

  const navigate = (tab, examId = null) => {
    const url = tab === 'exam'
      ? `/doctor/exam${examId ? `/${encodeURIComponent(examId)}` : ''}`
      : tab === 'review_queue' ? '/doctor/reviews'
      : '/doctor/appointments';
    if (window.location.pathname !== url) window.history.pushState(null, '', url);
    setRoute({ tab, examId: tab === 'exam' ? examId : null });
    // Nhớ ca đang khám để quay lại Phòng khám từ thanh bên
    if (tab === 'exam' && examId) setLastExamId(examId);
  };
  const setDoctorActiveTab = (tab) => navigate(tab, tab === 'exam' ? lastExamId : null);
  const openExam = (id) => navigate('exam', id);

  const [lastExamId, setLastExamId] = useState(() => {
    const r = parseDoctorPath();
    return r.examId || sessionStorage.getItem('pawderm_last_exam') || null;
  });
  useEffect(() => {
    if (lastExamId) sessionStorage.setItem('pawderm_last_exam', lastExamId);
  }, [lastExamId]);

  useEffect(() => {
    const onPop = () => setRoute(parseDoctorPath());
    window.addEventListener('popstate', onPop);
    // Chuẩn hóa URL lần đầu (VD: /doctor -> /doctor/appointments)
    if (!/^\/doctor\/(appointments|exam|reviews)/.test(window.location.pathname)) {
      window.history.replaceState(null, '', '/doctor/appointments');
    }
    return () => window.removeEventListener('popstate', onPop);
  }, []);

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
  const [specialty, setSpecialty] = useState(currentUser?.specialty || 'Chuyên khoa Da liễu và Ký sinh trùng thú nhỏ');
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
      alert('✅ Bác sĩ đã xác nhận chẩn đoán của AI là đúng!');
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
      alert(`✏️ Đã lưu chẩn đoán của bác sĩ: "${correctedDisease}". Ca này được đưa vào dữ liệu huấn luyện lại AI.`);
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
            style={{ marginTop: '10px', width: '100%', justifyContent: 'center', fontSize: 'calc(13px', padding: '6px 10px' }}
          >
            <UserCog size={13} />
            <span>Cập nhật hồ sơ</span>
          </button>
        </div>

        <nav className="admin-sidebar-nav" aria-label="Điều hướng bác sĩ">
          <div className="admin-sidebar-role" style={{ padding: '6px 12px 2px' }}>Khám bệnh</div>
          <button
            type="button"
            className={`admin-nav-item ${doctorActiveTab === 'appointments' ? 'active' : ''}`}
            onClick={() => setDoctorActiveTab('appointments')}
          >
            <CalendarCheck size={17} />
            <span>Hàng đợi khám (STT)</span>
          </button>
          <button
            type="button"
            className={`admin-nav-item ${doctorActiveTab === 'exam' ? 'active' : ''}`}
            onClick={() => setDoctorActiveTab('exam')}
          >
            <DoorOpen size={17} />
            <span>Phòng khám</span>
          </button>

          <div className="admin-sidebar-role" style={{ padding: '12px 12px 2px' }}>Ảnh AI</div>
          <button
            type="button"
            className={`admin-nav-item ${doctorActiveTab === 'review_queue' ? 'active' : ''}`}
            onClick={() => setDoctorActiveTab('review_queue')}
          >
            <Microscope size={17} />
            <span style={{ flex: 1 }}>Chẩn đoán bác sĩ</span>
            <span style={{
              background: doctorActiveTab === 'review_queue' ? '#0F766E' : '#E2E8F0',
              color: doctorActiveTab === 'review_queue' ? '#FFFFFF' : '#334155',
              fontSize: 'calc(12px', fontWeight: 700, padding: '2px 7px', borderRadius: '999px'
            }}>
              {queue.filter(q => q.review_status === 'pending' || !q.review_status).length}
            </span>
          </button>
        </nav>

        <div className="admin-sidebar-footer">
          <div className="admin-sidebar-role">Chẩn đoán ảnh AI</div>
          <div style={{ display: 'flex', justifyContent: 'space-between', marginTop: '6px', fontSize: 'calc(13.5px', color: '#334155' }}>
            <span>Đã chẩn đoán:</span>
            <strong>{stats.total_reviewed || 0} ca</strong>
          </div>
          <div style={{ display: 'flex', justifyContent: 'space-between', marginTop: '3px', fontSize: 'calc(13.5px', color: '#0F766E' }}>
            <span>Đồng thuận AI:</span>
            <strong>{stats.agreement_rate ?? 100}%</strong>
          </div>
        </div>
      </aside>

      {/* Main Clinical Workspace */}
      <div className="admin-saas-main">
        {/* TRANG 1: HÀNG ĐỢI KHÁM THEO STT */}
        {doctorActiveTab === 'appointments' && (
          <DoctorAppointmentQueue currentUser={currentUser} onOpenExam={openExam} />
        )}

        {/* TRANG 2: PHÒNG KHÁM — KHÁM TỪNG BƯỚC CHO MỘT BỆNH NHÂN */}
        {doctorActiveTab === 'exam' && (
          <DoctorExamRoom
            key={route.examId || 'empty'}
            appointmentId={route.examId}
            currentUser={currentUser}
            onBack={() => navigate('appointments')}
            onOpenAppointment={openExam}
            onChanged={loadStats}
          />
        )}


        {/* TRANG 3: CHẨN ĐOÁN BÁC SĨ TRÊN ẢNH AI (ẩn danh, phục vụ học chủ động) */}
        {doctorActiveTab === 'review_queue' && (
          <>
            <div className="privacy-banner-strip mb-3" style={{ fontSize: 'calc(13.5px', padding: '10px 14px', borderRadius: '10px' }}>
              <ShieldAlert size={16} className="text-warning mr-2" style={{ flexShrink: 0 }} />
              <span>
                <strong>Chẩn đoán bác sĩ trên ảnh AI:</strong> Thông tin cá nhân của khách hàng đã được ẩn danh. Bác sĩ xem ảnh tổn thương, xác nhận chẩn đoán của AI hoặc đưa ra chẩn đoán đúng — các ca được hiệu chỉnh sẽ dùng để huấn luyện lại mô hình.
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
