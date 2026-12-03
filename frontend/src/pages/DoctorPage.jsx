import React, { useState, useEffect } from 'react';
import { ShieldAlert, CalendarCheck, Sparkles } from 'lucide-react';
import { doctorService } from '../services/doctorService';
import { authService } from '../services/authService';

import DoctorHeader from '../components/doctor/DoctorHeader';
import DoctorReviewQueue from '../components/doctor/DoctorReviewQueue';
import DoctorCaseDetail, { COMMON_DISEASES_OPTIONS } from '../components/doctor/DoctorCaseDetail';
import DoctorProfileModal from '../components/doctor/DoctorProfileModal';
import DoctorAppointmentQueue from '../components/doctor/DoctorAppointmentQueue';
import '../styles/doctorPortal.css';

export default function DoctorPage({ currentUser, onProfileUpdated }) {
  const DOCTOR_TAB_URLS = {
    appointments: '/doctor/appointments',
    review_queue: '/doctor/reviews'
  };
  const [doctorActiveTab, setDoctorActiveTab] = useState(() => {
    const p = window.location.pathname.replace(/\/+$/, '');
    return p === '/doctor/reviews' ? 'review_queue' : 'appointments';
  }); // 'appointments' | 'review_queue'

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
    <div className="portal-container doctor-portal">
      {/* THANH TIÊU ĐỀ BÁC SĨ TINH GỌN (THAY THẾ BẢNG TRẮNG TO ĐÙNG) */}
      <div className="flex-between flex-wrap gap-3 mb-3 p-3 doc-pg-card-box-1">
        <div className="doc-pg-flex-row-1">
          <div className="doc-pg-flex-between-1">
            🩺
          </div>
          <div>
            <div className="doc-pg-flex-row-2">
              <h2 className="doc-pg-text-1">
                {currentUser?.full_name || 'BS. CKII Nguyễn Thị Mai Hương'}
              </h2>
              <span className="badge-expert doc-pg-text-2">
                ✓ Bác sĩ thú y đã xác thực
              </span>
            </div>
            <p className="doc-pg-text-3">
              📍 {currentUser?.clinic_name || clinicName} &bull; 🎓 {currentUser?.specialty || specialty}
            </p>
          </div>
        </div>

        <div className="doc-pg-flex-row-3">
          <button
            className="btn-outline-action doc-pg-text-4"
           
            onClick={() => setShowProfileEdit(true)}
          >
            Cập nhật nơi công tác
          </button>
        </div>
      </div>

      {/* THANH CHUYỂN ĐỔI TAB LÀM VIỆC CỦA BÁC SĨ */}
      <div className="sub-nav-tabs mb-4">
        <button
          className={`sub-tab-btn ${doctorActiveTab === 'appointments' ? 'active' : ''}`}
          onClick={() => setDoctorActiveTab('appointments')}
        >
          <CalendarCheck size={16} />
          <span>Lịch hẹn & Tiếp nhận khám theo STT</span>
        </button>
        <button
          className={`sub-tab-btn ${doctorActiveTab === 'review_queue' ? 'active' : ''}`}
          onClick={() => setDoctorActiveTab('review_queue')}
        >
          <Sparkles size={16} />
          <span>Thẩm định ảnh AI & Dán nhãn Retrain ({queue.length})</span>
        </button>
      </div>

      {/* TAB 1: LỊCH HẸN & KHÁM SƠ BỘ KHÁCH HÀNG */}
      {doctorActiveTab === 'appointments' && (
        <DoctorAppointmentQueue currentUser={currentUser} />
      )}

      {/* TAB 2: THẨM ĐỊNH CA BỆNH AI */}
      {doctorActiveTab === 'review_queue' && (
        <>
          {/* THÔNG BÁO BẢO MẬT DỮ LIỆU */}
          <div className="privacy-banner-strip mb-4">
            <ShieldAlert size={18} className="text-warning mr-2" />
            <span>
              <strong>BẢO MẬT Y TẾ THÚ Y:</strong> Toàn bộ thông tin cá nhân của khách hàng (họ tên, SĐT, địa chỉ) 
              đã được hệ thống tự động mã hóa & ẩn danh nhằm tuân thủ quy tắc riêng tư. Bác sĩ chỉ xem đặc điểm lâm sàng của ca bệnh.
            </span>
          </div>

          <div className="doctor-review-layout">
            {/* CỘT TRÁI: HÀNG ĐỢI CA BỆNH */}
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

            {/* CỘT PHẢI: CHI TIẾT CA BỆNH & FORM THẨM ĐỊNH (RE-LABELING) */}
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
