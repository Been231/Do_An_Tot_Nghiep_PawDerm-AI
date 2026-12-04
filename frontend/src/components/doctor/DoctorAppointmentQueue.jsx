import React, { useState, useEffect, useMemo } from 'react';
import {
  CalendarCheck, Clock, MapPin, Phone, Stethoscope, AlertCircle, CheckCircle2,
  Send, RefreshCw, User, ChevronRight, X, Sparkles, CreditCard, Play, Eye,
  Maximize2, ArrowRight, ShieldCheck, Tag, FileText, Check, ChevronDown, Printer
} from 'lucide-react';
import { appointmentService } from '../../services/appointmentService';
import { printHospitalMedicalSlip } from '../../utils/printMedicalSlip';
import '../../styles/doctorPortal.css';
import { formatDateVN } from '../../utils/formatDate';

// Danh sách 4 nhóm bệnh da liễu cốt lõi chuẩn của hệ thống AI
const CLINICAL_DISEASE_OPTIONS = [
  'Bệnh nấm da',
  'Bệnh ghẻ da',
  'Viêm da & Ve rận',
  'Da khỏe mạnh'
];

const SEVERITY_LEVELS = [
  'Nhẹ - Có thể tự theo dõi & chăm sóc tại nhà',
  'Trung bình - Cần đến viện soi vi nấm & cạo biểu bì',
  'Nguy hiểm - Cần đưa bé đến viện cấp cứu ngay'
];

const COMMON_TESTS = [
  'Soi tươi vi nấm dưới kính hiển vi 40x - 100x',
  'Cạo biểu bì sâu tìm ve bao lông Demodex',
  'Soi đèn Wood (UV Wood’s lamp) phát hiện nấm sợi',
  'Nhuộm Gram kiểm tra vi khuẩn tụ cầu (Staphylococcus)',
  'Test nhanh dị nguyên & kháng sinh đồ'
];

export default function DoctorAppointmentQueue({ currentUser }) {
  const [appointments, setAppointments] = useState([]);
  const [queueSummary, setQueueSummary] = useState(null);
  const [loading, setLoading] = useState(false);

  // Bộ lọc
  const [selectedDate, setSelectedDate] = useState(() => {
    const now = new Date();
    return now.toISOString().slice(0, 10);
  });
  const [dateFilterMode, setDateFilterMode] = useState('today'); // 'all' | 'today' | 'tomorrow' | 'custom'
  const [selectedSlot, setSelectedSlot] = useState(() => {
    const now = new Date();
    const mins = now.getHours() * 60 + now.getMinutes();
    if (mins >= 8 * 60 && mins < 9 * 60 + 30) return '08:00 - 09:30';
    if (mins >= 9 * 60 + 30 && mins < 11 * 60) return '09:30 - 11:00';
    if (mins >= 14 * 60 && mins < 15 * 60 + 30) return '14:00 - 15:30';
    if (mins >= 15 * 60 + 30 && mins < 17 * 60) return '15:30 - 17:00';
    return 'all';
  }); // 'all' | '08:00 - 09:30' ...
  const [statusFilter, setStatusFilter] = useState('all'); // 'all' | 'pending' | 'in_progress' | 'paid' | 'confirmed' | 'completed'

  // Modal Khám sơ bộ & Hội chẩn
  const [selectedAppointment, setSelectedAppointment] = useState(null);
  const [showExamModal, setShowExamModal] = useState(false);
  const [examTab, setExamTab] = useState('agree'); // 'agree' | 'custom'
  const [clinicalDiagnosis, setClinicalDiagnosis] = useState('');
  const [severityLevel, setSeverityLevel] = useState(SEVERITY_LEVELS[1]);
  const [selectedTests, setSelectedTests] = useState([COMMON_TESTS[0]]);
  const [doctorAdvice, setDoctorAdvice] = useState('');
  const [doctorPrescription, setDoctorPrescription] = useState('');
  const [savingExam, setSavingExam] = useState(false);

  // Modal Phóng to ảnh tổn thương
  const [zoomedImage, setZoomedImage] = useState(null);

  // Danh sách 4 khung giờ chuẩn của viện & xác định ca trực hiện tại theo giờ thực tế
  const TIME_SLOTS = [
    '08:00 - 09:30',
    '09:30 - 11:00',
    '14:00 - 15:30',
    '15:30 - 17:00'
  ];

  const currentShiftSlot = useMemo(() => {
    const now = new Date();
    const mins = now.getHours() * 60 + now.getMinutes();
    if (mins < 9 * 60 + 30) return '08:00 - 09:30';
    if (mins < 11 * 60) return '09:30 - 11:00';
    if (mins < 15 * 60 + 30) return '14:00 - 15:30';
    if (mins < 17 * 60) return '15:30 - 17:00';
    return '';
  }, []);

  // Tính ngày hôm nay & ngày mai
  const todayStr = useMemo(() => new Date().toISOString().slice(0, 10), []);
  const tomorrowStr = useMemo(() => {
    const d = new Date();
    d.setDate(d.getDate() + 1);
    return d.toISOString().slice(0, 10);
  }, []);

  useEffect(() => {
    loadAppointments();
  }, [selectedDate, dateFilterMode, selectedSlot, statusFilter]);

  const loadAppointments = async () => {
    setLoading(true);
    try {
      const filters = {};
      if (dateFilterMode === 'today') {
        filters.date = todayStr;
      } else if (dateFilterMode === 'tomorrow') {
        filters.date = tomorrowStr;
      } else if (dateFilterMode === 'custom' && selectedDate) {
        filters.date = selectedDate;
      } else if (dateFilterMode === 'all') {
        filters.date = 'all';
      }
      if (selectedSlot !== 'all') {
        filters.time_slot = selectedSlot;
      }
      if (statusFilter !== 'all') {
        filters.status = statusFilter;
      }

      const res = await appointmentService.getDoctorAppointments(filters);
      setAppointments(res.appointments || []);
      setQueueSummary(res.summary || null);
    } catch (e) {
      console.warn('Lỗi tải danh sách lịch khám:', e);
    } finally {
      setLoading(false);
    }
  };

  const handleDateModeChange = (mode) => {
    setDateFilterMode(mode);
    if (mode === 'today') {
      setSelectedDate(todayStr);
    } else if (mode === 'tomorrow') {
      setSelectedDate(tomorrowStr);
    }
  };

  // Bác sĩ bấm gọi ca tiếp theo vào phòng khám
  const handleCallNextPatient = async () => {
    // Tìm ca đang chờ (pending) có STT nhỏ nhất
    const pendingList = appointments.filter(a => a.status === 'pending');
    if (pendingList.length === 0) {
      alert('Hiện không còn bệnh nhân nào đang chờ trong danh sách ca trực này!');
      return;
    }
    const nextPatient = pendingList[0];
    await handleCallPatient(nextPatient.id, nextPatient.pet_name, nextPatient.queue_code);
  };

  // Bác sĩ bấm gọi một ca cụ thể vào phòng khám
  const handleCallPatient = async (aptId, petName, queueCode) => {
    try {
      await appointmentService.callPatient(aptId);
      alert(`📢 ĐÃ GỌI VÀO PHÒNG KHÁM: [${queueCode || 'STT'}] Bé "${petName}". Trạng thái chuyển sang: Đang khám!`);
      loadAppointments();
    } catch (e) {
      alert('Lỗi: ' + e.message);
    }
  };

  // Bác sĩ mở Modal Khám sơ bộ & Hội chẩn
  const handleOpenExamModal = (apt) => {
    setSelectedAppointment(apt);
    // Nếu có kết quả AI chẩn đoán đính kèm
    if (apt.ai_disease_name) {
      setClinicalDiagnosis(apt.doctor_pre_diagnosis || apt.ai_disease_name);
      setExamTab(apt.doctor_pre_diagnosis && apt.doctor_pre_diagnosis !== apt.ai_disease_name ? 'custom' : 'agree');
    } else {
      setClinicalDiagnosis(apt.doctor_pre_diagnosis || CLINICAL_DISEASE_OPTIONS[0]);
      setExamTab('custom');
    }
    setSeverityLevel(apt.severity_level || SEVERITY_LEVELS[1]);
    setSelectedTests(apt.clinical_tests && apt.clinical_tests.length > 0 ? apt.clinical_tests : [COMMON_TESTS[0]]);
    setDoctorAdvice(apt.doctor_advice || 'Không tắm xà phòng hoặc bôi thuốc lạ trong 24h trước khi đến viện để soi vi nấm chuẩn xác. Đeo loa chống liếm liên tục tránh làm loét sâu hơn.');
    setDoctorPrescription(apt.doctor_prescription_notes || '');
    setShowExamModal(true);
  };

  // Bác sĩ lưu kết quả khám & hội chẩn
  const handleSaveExam = async (e) => {
    e.preventDefault();
    if (!selectedAppointment) return;

    setSavingExam(true);
    try {
      const reviewStatus = examTab === 'agree' ? 'agreed' : 'corrected';
      await appointmentService.submitPreDiagnosis(selectedAppointment.id, {
        doctor_id: currentUser?.id || 'doc-001',
        doctor_name: currentUser?.full_name || 'BS. CKII Nguyễn Thị Mai Hương',
        doctor_pre_diagnosis: clinicalDiagnosis,
        severity_level: severityLevel,
        clinical_tests: selectedTests,
        doctor_advice: doctorAdvice,
        doctor_prescription_notes: doctorPrescription,
        review_status: reviewStatus,
        status: 'confirmed'
      });

      alert(`✅ Đã lưu kết quả khám sơ bộ & gửi hướng dẫn cho chủ nuôi bé "${selectedAppointment.pet_name}" thành công!`);
      setShowExamModal(false);
      loadAppointments();
    } catch (err) {
      alert('Lỗi: ' + (err.message || 'Không thể lưu kết quả'));
    } finally {
      setSavingExam(false);
    }
  };

  // Bác sĩ hoàn tất ca khám
  const handleCompleteAppointment = async (aptId, petName) => {
    if (!window.confirm(`Xác nhận bé "${petName}" đã hoàn tất ca khám và điều trị tại bệnh viện?`)) return;
    try {
      await appointmentService.updateStatus(aptId, 'completed');
      alert(`✅ Đã hoàn tất ca khám cho bé "${petName}"!`);
      loadAppointments();
    } catch (err) {
      alert('Lỗi: ' + err.message);
    }
  };

  const toggleTest = (test) => {
    setSelectedTests(prev =>
      prev.includes(test) ? prev.filter(t => t !== test) : [...prev, test]
    );
  };

  return (
    <div className="doctor-appointment-queue-wrap">
      {/* 1. HEADER CHÍNH & NÚT LÀM MỚI */}
      <div className="flex-between flex-wrap gap-3 mb-3">
        <div>
          <h2 className="doc-q-flex-row-1">
            <span>🏥</span> Hàng đợi khám bệnh viện theo số thứ tự (STT)
          </h2>
          <p className="doc-q-text-1">
            Hệ thống bốc số tự động: Sắp xếp theo <strong>thứ tự ai tới trước - ai tới sau</strong>, tích hợp <strong>ảnh & kết quả chẩn đoán AI</strong> để bác sĩ hội chẩn nhanh.
          </p>
        </div>

        <div className="doc-q-flex-row-2">
          <button
            type="button"
            className="btn-filter-pill doc-q-card-box-1"
            onClick={loadAppointments}
            disabled={loading}
          >
            <RefreshCw size={14} className={loading ? 'spin' : ''} />
            <span>Làm mới danh sách ({appointments.length})</span>
          </button>

          <button
            type="button"
            className="btn-primary-gradient doc-q-flex-row-3"
            onClick={handleCallNextPatient}
          >
            <Play size={15} />
            <span>Gọi số tiếp theo</span>
          </button>
        </div>
      </div>

      {/* BẢNG ĐEN ĐIỀU KHIỂN CHÍNH - MÀN HÌNH BỐC SỐ BỆNH VIỆN THỜI GIAN THỰC */}
      <div
        className="live-queue-banner mb-4 doc-q-grid-1"
      >
        {/* CA ĐANG KHÁM HIỆN TẠI */}
        <div className="doc-q-flex-row-4">
          <div
            className="doc-q-flex-between-1"
          >
            🩺
          </div>
          <div className="doc-q-block-1">
            <div className="doc-q-flex-row-5">
              <span className="doc-q-card-box-2"></span>
              ĐANG TRONG PHÒNG KHÁM
            </div>
            {queueSummary?.current_calling ? (
              <div className="doc-q-block-2">
                <span className="doc-q-text-2">
                  {queueSummary.current_calling.queue_code}
                </span>
                <span className="doc-q-text-3">
                  {queueSummary.current_calling.pet_name}
                </span>
                <div className="doc-q-text-4">
                  Chủ nuôi: {queueSummary.current_calling.owner_name} &bull; {queueSummary.current_calling.appointment_time}
                </div>
              </div>
            ) : (
              <div className="doc-q-text-5">
                Phòng khám đang trống, sẵn sàng tiếp nhận
              </div>
            )}
          </div>
        </div>

        {/* BỆNH NHÂN TIẾP THEO */}
        <div className="doc-q-flex-row-6">
          <div
            className="doc-q-flex-between-2"
          >
            ⏳
          </div>
          <div className="doc-q-block-1">
            <div className="doc-q-text-6">
              TIẾP THEO (CHUẨN BỊ VÀO)
            </div>
            {queueSummary?.next_in_line ? (
              <div className="doc-q-block-2">
                <span className="doc-q-text-2">
                  {queueSummary.next_in_line.queue_code}
                </span>
                <span className="doc-q-text-7">
                  {queueSummary.next_in_line.pet_name}
                </span>
                <div className="doc-q-text-4">
                  Chủ nuôi: {queueSummary.next_in_line.owner_name} &bull; {queueSummary.next_in_line.appointment_time}
                </div>
              </div>
            ) : (
              <div className="doc-q-text-5">
                Không có bệnh nhân chờ trong ca trực này
              </div>
            )}
          </div>
        </div>

        {/* THỐNG KÊ NHANH 3 CHỈ SỐ GỌN */}
        <div className="doc-q-flex-between-3">
          <div className="doc-q-card-box-3">
            <div className="doc-q-text-8">{queueSummary?.total_booked ?? appointments.length}</div>
            <div className="doc-q-text-9">Tổng ca trực</div>
          </div>
          <div className="doc-q-card-box-3">
            <div className="doc-q-text-11">{queueSummary?.waiting_count ?? appointments.filter(a => a.status === 'pending').length}</div>
            <div className="doc-q-text-9">Đang chờ</div>
          </div>
          <div className="doc-q-card-box-3">
            <div className="doc-q-text-12">{queueSummary?.completed_count ?? appointments.filter(a => a.status === 'completed' || a.status === 'confirmed').length}</div>
            <div className="doc-q-text-9">Đã hoàn tất</div>
          </div>
        </div>
      </div>

      {/* THANH CÔNG CỤ LỌC NGÀY & KHUNG GIỜ TRỰC */}
      <div className="card p-3 mb-4 doc-q-card-box-4">
        <div className="doc-q-flex-row-7">
          {/* HÀNG 1: CHỌN NGÀY TRỰC */}
          <div className="doc-q-flex-row-8">
            <span className="doc-q-text-13">
              Ngày:
            </span>
            <div className="doc-q-flex-row-9">
              <button
                type="button"
                className={`btn-filter-pill ${dateFilterMode === 'all' ? 'active' : ''}`}
                onClick={() => handleDateModeChange('all')}
              >
                Tất cả
              </button>
              <button
                type="button"
                className={`btn-filter-pill ${dateFilterMode === 'today' ? 'active' : ''}`}
                onClick={() => handleDateModeChange('today')}
              >
                Hôm nay ({todayStr})
              </button>
              <button
                type="button"
                className={`btn-filter-pill ${dateFilterMode === 'tomorrow' ? 'active' : ''}`}
                onClick={() => handleDateModeChange('tomorrow')}
              >
                Ngày mai ({tomorrowStr})
              </button>
              <button
                type="button"
                className={`btn-filter-pill ${dateFilterMode === 'custom' ? 'active' : ''}`}
                onClick={() => handleDateModeChange('custom')}
              >
                Chọn ngày khác
              </button>
            </div>

            {dateFilterMode === 'custom' && (
              <input
                type="date"
                value={selectedDate}
                onChange={(e) => setSelectedDate(e.target.value)}
                className="doc-q-card-box-5"
              />
            )}
          </div>

          {/* HÀNG 2: CHỌN KHUNG GIỜ KHÁM (CA SÁNG / CHIỀU) */}
          <div className="doc-q-flex-row-10">
            <span className="doc-q-text-13">
              Khung giờ:
            </span>
            <div className="doc-q-flex-row-9">
              <button
                type="button"
                className={`btn-filter-pill ${selectedSlot === 'all' ? 'active' : ''}`}
                onClick={() => setSelectedSlot('all')}
              >
                Tất cả
              </button>
              {TIME_SLOTS.map((slot, i) => {
                const isCurrentShift = dateFilterMode === 'today' && currentShiftSlot === slot;
                const endPart = slot.split('-')[1]?.trim() || '';
                const [eh, em] = endPart.split(':').map(Number);
                const nowMins = new Date().getHours() * 60 + new Date().getMinutes();
                const isPastShift = dateFilterMode === 'today' && !isNaN(eh) && nowMins > (eh * 60 + (em || 0));
                return (
                  <button
                    key={i}
                    type="button"
                    className={`btn-filter-pill ${selectedSlot === slot ? 'active' : ''}`}
                    onClick={() => setSelectedSlot(slot)}
                    title={isCurrentShift ? 'Ca trực hiện tại theo giờ thực tế' : isPastShift ? 'Ca đã qua giờ' : `Lọc theo ca ${slot}`}
                    style={isPastShift && selectedSlot !== slot ? { opacity: 0.72 } : undefined}
                  >
                    {isCurrentShift ? `${slot} (Ca hiện tại)` : isPastShift ? `${slot} (Đã qua giờ)` : slot}
                  </button>
                );
              })}
            </div>
          </div>

          {/* HÀNG 3: LỌC THEO TRẠNG THÁI CA */}
          <div className="doc-q-flex-row-10">
            <span className="doc-q-text-13">
              Trạng thái:
            </span>
            <div className="doc-q-flex-row-9">
              <button
                type="button"
                className={`btn-filter-pill ${statusFilter === 'all' ? 'active' : ''}`}
                onClick={() => setStatusFilter('all')}
              >
                Tất cả ({appointments.length})
              </button>
              <button
                type="button"
                className={`btn-filter-pill ${statusFilter === 'pending' ? 'active' : ''}`}
                onClick={() => setStatusFilter('pending')}
              >
                Đang chờ ({appointments.filter(a => a.status === 'pending').length})
              </button>
              <button
                type="button"
                className={`btn-filter-pill ${statusFilter === 'in_progress' ? 'active' : ''} doc-q-text-14`}
                onClick={() => setStatusFilter('in_progress')}
              >
                Đang khám ({appointments.filter(a => a.status === 'in_progress').length})
              </button>
              <button
                type="button"
                className={`btn-filter-pill ${statusFilter === 'confirmed' ? 'active' : ''}`}
                onClick={() => setStatusFilter('confirmed')}
              >
                ✓ Đã có chẩn đoán ({appointments.filter(a => a.status === 'confirmed').length})
              </button>
              <button
                type="button"
                className={`btn-filter-pill ${statusFilter === 'completed' ? 'active' : ''}`}
                onClick={() => setStatusFilter('completed')}
              >
                ✅ Hoàn tất ({appointments.filter(a => a.status === 'completed').length})
              </button>
            </div>
          </div>
        </div>
      </div>

      {/* 4. DANH SÁCH BỆNH NHÂN THEO THỨ TỰ BỐC SỐ (AI TỚI TRƯỚC LÊN TRƯỚC) */}
      {loading ? (
        <div className="card text-center p-5">
          <div className="donut-spinner mx-auto mb-3" />
          <p className="doc-q-text-15">Đang tải hàng đợi bệnh nhân...</p>
        </div>
      ) : appointments.length === 0 ? (
        <div className="card text-center p-5 doc-q-card-box-4">
          <div className="doc-q-text-16">🐾🗓️</div>
          <h4 className="doc-q-text-17">
            Không có ca khám nào trong ca trực này
          </h4>
          <p className="doc-q-text-18">
            Hãy chọn mốc ngày khác hoặc khung giờ khác để theo dõi hàng đợi bệnh nhân.
          </p>
        </div>
      ) : (
        <div className="doc-q-flex-row-11">
          {appointments.map((apt, index) => {
            const isCurrentCalling = apt.status === 'in_progress';
            const isPaid = apt.payment_status === 'paid';
            const hasAI = Boolean(apt.ai_disease_name || apt.ai_image_url);

            return (
              <div
                key={apt.id || index}
                className={`card doctor-patient-row-card animate-fadeIn ${isCurrentCalling ? 'calling-active' : ''} doc-q-card-box-6`}
                style={{ border: isCurrentCalling
                    ? '2px solid #ea580c'
                    : apt.status === 'confirmed'
                    ? '1.5px solid var(--primary-teal)'
                    : '1px solid var(--border-subtle)', background: isCurrentCalling
                    ? 'linear-gradient(135deg, rgba(234, 88, 12, 0.04) 0%, rgba(255, 255, 255, 0.95) 100%)'
                    : 'var(--card-bg)', boxShadow: isCurrentCalling ? '0 6px 20px rgba(234, 88, 12, 0.15)' : 'var(--shadow-sm)' }}
              >
                {/* DÒNG 1: HUY HIỆU STT BỐC SỐ + KHUNG GIỜ + TRẠNG THÁI THANH TOÁN */}
                <div className="flex-between flex-wrap gap-2 mb-3 pb-2 doc-q-block-3">
                  <div className="doc-q-flex-row-8">
                    {/* HUY HIỆU SỐ THỨ TỰ BỐC SỐ CỰC TO VÀ RÕ RÀNG */}
                    <div
                      className="doc-q-flex-row-12" style={{ background: isCurrentCalling
                          ? 'linear-gradient(135deg, #ea580c, #f97316)'
                          : apt.status === 'confirmed' || apt.status === 'completed'
                          ? '#ecfdf5'
                          : '#eff6ff', color: isCurrentCalling ? '#ffffff' : apt.status === 'confirmed' || apt.status === 'completed' ? '#059669' : '#1d4ed8', border: isCurrentCalling ? 'none' : apt.status === 'confirmed' || apt.status === 'completed' ? '1.5px solid #a7f3d0' : '1.5px solid #bfdbfe', boxShadow: isCurrentCalling ? '0 3px 10px rgba(234, 88, 12, 0.4)' : 'none' }}
                    >
                      <span>🎟️</span>
                      <span>{apt.queue_code || `STT-${String(apt.queue_number || index + 1).padStart(2, '0')}`}</span>
                    </div>

                    <span className="doc-q-text-19">
                      Mã phiếu: <strong>#{apt.id}</strong>
                    </span>

                    <span className="doc-q-card-box-7">
                      📅 <strong>{formatDateVN(apt.appointment_date)}</strong> (Khung: <strong>{apt.appointment_time}</strong>)
                    </span>

                    {/* BADGE THỨ TỰ ĐẾN / TỚI TRƯỚC TỚI SAU */}
                    <span
                      className="doc-q-card-box-8"
                    >
                      Bốc số lúc: {apt.created_at ? new Date(apt.created_at).toLocaleTimeString('vi-VN', { hour: '2-digit', minute: '2-digit' }) : '08:00'}
                    </span>
                  </div>

                  <div className="doc-q-flex-row-13">
                    {/* BADGE THANH TOÁN VIETQR */}
                    {isPaid ? (
                      <span
                        className="doc-q-flex-row-14"
                      >
                        <CreditCard size={12} />
                        <span>ĐÃ THANH TOÁN ({(apt.payment_amount || 200000).toLocaleString('vi-VN')}đ)</span>
                      </span>
                    ) : apt.payment_status === 'expired' ? (
                      <span
                        className="doc-q-card-box-9"
                      >
                        HẾT HẠN QR
                      </span>
                    ) : (
                      <span
                        className="doc-q-card-box-10"
                      >
                        CHỜ THANH TOÁN
                      </span>
                    )}

                    {/* TRẠNG THÁI KHÁM */}
                    <span
                      className="doc-q-card-box-11" style={{ background: isCurrentCalling
                          ? '#ea580c'
                          : apt.status === 'confirmed'
                          ? 'var(--primary-teal-light)'
                          : apt.status === 'completed'
                          ? 'var(--success-light)'
                          : '#f1f5f9', color: isCurrentCalling
                          ? '#ffffff'
                          : apt.status === 'confirmed'
                          ? 'var(--primary-teal-dark)'
                          : apt.status === 'completed'
                          ? 'var(--success)'
                          : '#64748b' }}
                    >
                      {isCurrentCalling
                        ? '🩺 ĐANG TRONG PHÒNG KHÁM'
                        : apt.status === 'confirmed'
                        ? '✓ Đã có chẩn đoán'
                        : apt.status === 'completed'
                        ? '✅ Đã hoàn tất'
                        : '⏳ Chờ đến lượt'}
                    </span>
                  </div>
                </div>

                {/* DÒNG 2: BỐ CỤC 3 KHỐI: THÔNG TIN THÚ CƯNG - DỮ LIỆU CHẨN ĐOÁN AI - KẾT LUẬN BÁC SĨ */}
                <div className="doc-q-grid-2">
                  {/* CỘT 1: THÚ CƯNG & CHỦ NUÔI */}
                  <div>
                    <div className="doc-q-flex-row-15">
                      <div
                        className="doc-q-flex-between-4"
                      >
                        {apt.pet_species?.includes('Mèo') ? '🐱' : '🐶'}
                      </div>
                      <div>
                        <h4 className="doc-q-text-20">
                          {apt.pet_name}
                        </h4>
                        <div className="doc-q-text-21">
                          Loài: <strong>{apt.pet_species}</strong>
                        </div>
                      </div>
                    </div>

                    <div className="doc-q-text-22">
                      <div>Chủ nuôi: <strong>{apt.owner_name}</strong></div>
                      <div>
                        SĐT: <a href={`tel:${apt.phone}`} className="doc-q-text-23">{apt.phone}</a>
                      </div>
                      <div className="doc-q-text-24">
                        🎯 {apt.service_title}
                      </div>
                    </div>

                    {apt.notes && (
                      <div className="doc-q-card-box-12">
                        <strong>Mô tả của khách:</strong> "{apt.notes}"
                      </div>
                    )}
                  </div>

                  {/* CỘT 2: KHỐI KẾT QUẢ CHẨN ĐOÁN AI ĐÍNH KÈM (TRỌNG TÂM) */}
                  <div
                    className="doc-q-card-box-13" 
                  >
                    <div className="flex-between mb-2">
                      <div className="doc-q-flex-row-16" >
                        <Sparkles size={14} />
                        <span>KẾT QUẢ CHẨN ĐOÁN AI ĐÍNH KÈM</span>
                      </div>
                      {hasAI && (
                        <span
                          className="doc-q-card-box-14"
                        >
                          {apt.ai_confidence}% Tin cậy
                        </span>
                      )}
                    </div>

                    {hasAI ? (
                      <div className="doc-q-flex-row-17">
                        {/* ẢNH TỔN THƯƠNG DA LIỄU CHỤP TỪ AI */}
                        {apt.ai_image_url ? (
                          <div
                            className="doc-q-block-4"
                            onClick={() => setZoomedImage(apt.ai_image_url)}
                            title="Bấm để phóng to xem chi tiết bờ viền nấm/ghẻ"
                          >
                            <img
                              src={apt.ai_image_url}
                              alt="Ảnh tổn thương da"
                              className="doc-q-card-box-15"
                            />
                            <div
                              className="doc-q-flex-row-18"
                            >
                              <Maximize2 size={10} />
                            </div>
                          </div>
                        ) : (
                          <div
                            className="doc-q-flex-between-5"
                          >
                            Không có ảnh
                          </div>
                        )}

                        <div className="doc-q-block-5">
                          <div className="doc-q-text-25">
                            {apt.ai_disease_name}
                          </div>
                          <div className="doc-q-text-26">
                            Mức độ AI cảnh báo: <strong>{apt.ai_severity || 'Trung bình'}</strong>
                          </div>

                          {/* THANH XÁC SUẤT NẾU CÓ */}
                          {apt.ai_probabilities && apt.ai_probabilities.length > 0 && (
                            <div className="doc-q-flex-row-19">
                              {apt.ai_probabilities.slice(0, 2).map((p, pIdx) => (
                                <span
                                  key={pIdx}
                                  className="doc-q-card-box-16"
                                >
                                  {p.label}: {p.percent}%
                                </span>
                              ))}
                            </div>
                          )}
                        </div>
                      </div>
                    ) : (
                      <div className="doc-q-text-27">
                        Khách hàng đặt lịch trực tiếp tại viện (Chưa quét qua tính năng chẩn đoán AI).
                      </div>
                    )}
                  </div>

                  {/* CỘT 3: KẾT QUẢ KHÁM & PHÁC ĐỒ CỦA BÁC SĨ (NẾU ĐÃ KHÁM) */}
                  <div
                    className="doc-q-card-box-13" 
                  >
                    <div className="doc-q-flex-row-20">
                      <Stethoscope size={14} />
                      <span>KẾT LUẬN CỦA BÁC SĨ</span>
                    </div>

                    {apt.doctor_pre_diagnosis ? (
                      <div className="doc-q-text-28">
                        <div className="doc-q-text-29">
                          {apt.doctor_pre_diagnosis}
                        </div>
                        <div className="doc-q-text-30">
                          Độ ưu tiên: <strong>{apt.severity_level}</strong>
                        </div>
                        {apt.clinical_tests && apt.clinical_tests.length > 0 && (
                          <div className="doc-q-text-31">
                            🔬 {apt.clinical_tests.length} xét nghiệm chỉ định
                          </div>
                        )}
                        <div className="doc-q-text-32">
                          "{apt.doctor_advice}"
                        </div>
                      </div>
                    ) : (
                      <div className="doc-q-text-33">
                        Bác sĩ chưa tiếp nhận khám. Vui lòng bấm "Khám & Hội chẩn sau AI" để đưa ra kết luận.
                      </div>
                    )}
                  </div>
                </div>

                {/* DÒNG 3: CÁC NÚT THAO TÁC CỦA BÁC SĨ */}
                <div className="doc-q-flex-between-6">
                  {/* NÚT GỌI VÀO PHÒNG KHÁM */}
                  {apt.status === 'pending' && (
                    <button
                      type="button"
                      className="btn-filter-pill doc-q-flex-row-21"
                      onClick={() => handleCallPatient(apt.id, apt.pet_name, apt.queue_code)}
                    >
                      <Play size={14} />
                      <span>Mời vào phòng khám</span>
                    </button>
                  )}

                  {/* NÚT KHÁM SƠ BỘ & HỘI CHẨN AI */}
                  <button
                    type="button"
                    className="btn-primary-gradient doc-q-flex-row-22"
                    onClick={() => handleOpenExamModal(apt)}
                  >
                    <Stethoscope size={15} />
                    <span>{apt.doctor_pre_diagnosis ? 'Sửa chẩn đoán & Hội chẩn AI' : 'Khám & Hội chẩn sau AI'}</span>
                  </button>

                  {/* NÚT IN PHIẾU KẾT QUẢ KHÁM LÂM SÀNG */}
                  {apt.doctor_pre_diagnosis && (
                    <button
                      type="button"
                      className="btn-export-pdf compact"
                      onClick={() => printHospitalMedicalSlip(apt)}
                      title="In hoặc xuất PDF Phiếu kết quả khám lâm sàng & chỉ định"
                    >
                      <Printer size={14} />
                      <span>In phiếu khám</span>
                    </button>
                  )}

                  {/* NÚT HOÀN TẤT CA KHÁM */}
                  {apt.status !== 'completed' && (
                    <button
                      type="button"
                      className="btn-filter-pill doc-q-flex-row-23"
                      onClick={() => handleCompleteAppointment(apt.id, apt.pet_name)}
                      title="Xác nhận hoàn tất ca khám cho bệnh nhân"
                    >
                      <CheckCircle2 size={15} />
                      <span>Hoàn tất ca khám</span>
                    </button>
                  )}
                </div>
              </div>
            );
          })}
        </div>
      )}

      {/* 5. MODAL KHÁM SƠ BỘ & HỘI CHẨN ĐỐI CHIẾU KẾT QUẢ AI */}
      {showExamModal && selectedAppointment && (
        <div
          className="pf-overlay doc-q-flex-between-7"
          onClick={() => setShowExamModal(false)}
        >
          <div
            className="pf-modal-clean doc-q-card-box-17"
            onClick={(e) => e.stopPropagation()}
          >
            {/* MODAL HEADER */}
            <div className="flex-between pb-3 mb-3 doc-q-block-3">
              <div className="doc-q-flex-row-2">
                <div className="doc-q-flex-between-8">
                  <Stethoscope size={20} className="doc-q-text-34" />
                </div>
                <div>
                  <h3 className="doc-q-text-35">
                    Khám & hội chẩn lâm sàng ({selectedAppointment.queue_code || 'STT'})
                  </h3>
                  <div className="doc-q-text-19">
                    Bệnh nhân: <strong>{selectedAppointment.pet_name}</strong> ({selectedAppointment.pet_species}) · Chủ nuôi: <strong>{selectedAppointment.owner_name}</strong> ({selectedAppointment.phone})
                  </div>
                </div>
              </div>
              <button
                type="button"
                className="pf-close doc-q-card-box-18"
                onClick={() => setShowExamModal(false)}
              >
                ✕
              </button>
            </div>

            {/* BỐ CỤC 2 CỘT: CỘT TRÁI DỮ LIỆU AI - CỘT PHẢI KẾT LUẬN BÁC SĨ */}
            <form onSubmit={handleSaveExam}>
              <div className="doc-q-grid-3">
                {/* CỘT TRÁI: DỮ LIỆU & ẢNH QUÉT CỦA MÔ HÌNH AI */}
                <div className="doc-q-card-box-19">
                  <div className="doc-q-flex-row-24">
                    <Sparkles size={15} />
                    <span>DỮ LIỆU AI QUÉT BAN ĐẦU</span>
                  </div>

                  {/* ẢNH TỔN THƯƠNG DA */}
                  {selectedAppointment.ai_image_url ? (
                    <div className="doc-q-block-6">
                      <img
                        src={selectedAppointment.ai_image_url}
                        alt="Ảnh tổn thương da"
                        className="doc-q-card-box-20"
                      />
                      <button
                        type="button"
                        onClick={() => setZoomedImage(selectedAppointment.ai_image_url)}
                        className="doc-q-flex-row-25"
                      >
                        <Maximize2 size={12} />
                        <span>Phóng to xem</span>
                      </button>
                    </div>
                  ) : (
                    <div className="doc-q-flex-between-9">
                      Chưa có ảnh quét từ AI
                    </div>
                  )}

                  {/* THÔNG TIN AI DỰ ĐOÁN */}
                  <div className="doc-q-card-box-21">
                    <div className="doc-q-text-36">Mô hình AI dự đoán:</div>
                    <div className="doc-q-text-37">
                      {selectedAppointment.ai_disease_name || 'Chưa qua quét AI'}
                    </div>
                    {selectedAppointment.ai_confidence > 0 && (
                      <div className="doc-q-text-38">
                        Độ tin cậy: {selectedAppointment.ai_confidence}%
                      </div>
                    )}

                    {selectedAppointment.notes && (
                      <div className="doc-q-text-39">
                        <strong>Mô tả lâm sàng của chủ:</strong> "{selectedAppointment.notes}"
                      </div>
                    )}
                  </div>
                </div>

                {/* CỘT PHẢI: QUYẾT ĐỊNH CHUYÊN MÔN CỦA BÁC SĨ */}
                <div>
                  {/* TAB CHỌN NHANH: ĐỒNG Ý AI HAY CHỈNH SỬA */}
                  {selectedAppointment.ai_disease_name && (
                    <div className="sub-nav-tabs mb-3 doc-q-card-box-22">
                      <button
                        type="button"
                        className={`sub-tab-btn ${examTab === 'agree' ? 'active' : ''} doc-q-text-40`}
                        onClick={() => {
                          setExamTab('agree');
                          setClinicalDiagnosis(selectedAppointment.ai_disease_name);
                        }}
                      >
                        <Check size={14} />
                        <span>Đồng thuận với kết quả AI</span>
                      </button>
                      <button
                        type="button"
                        className={`sub-tab-btn ${examTab === 'custom' ? 'active' : ''} doc-q-text-40`}
                        onClick={() => setExamTab('custom')}
                      >
                        <span>✏️ Chẩn đoán y khoa khác</span>
                      </button>
                    </div>
                  )}

                  {/* CHỌN BỆNH CHẨN ĐOÁN LÂM SÀNG */}
                  <div className="mb-3">
                    <label className="doc-q-text-41">
                      Bác sĩ kết luận chẩn đoán lâm sàng *
                    </label>
                    <select
                      className="clean-input-pill mb-2 doc-q-card-box-23"
                      value={clinicalDiagnosis}
                      onChange={(e) => setClinicalDiagnosis(e.target.value)}
                    >
                      {CLINICAL_DISEASE_OPTIONS.map((opt, i) => (
                        <option key={i} value={opt}>{opt}</option>
                      ))}
                      <option value="custom_other">+ Nhập bệnh lý khác...</option>
                    </select>

                    {clinicalDiagnosis === 'custom_other' && (
                      <input
                        type="text"
                        className="clean-input-pill doc-q-card-box-23"
                        placeholder="Nhập tên bệnh chẩn đoán..."
                        onChange={(e) => setClinicalDiagnosis(e.target.value)}
                       
                        required
                      />
                    )}
                  </div>

                  {/* MỨC ĐỘ ƯU TIÊN / NGUY HIỂM */}
                  <div className="mb-3">
                    <label className="doc-q-text-41">
                      Đánh giá mức độ ưu tiên lâm sàng *
                    </label>
                    <select
                      className="clean-input-pill doc-q-card-box-23"
                      value={severityLevel}
                      onChange={(e) => setSeverityLevel(e.target.value)}
                    >
                      {SEVERITY_LEVELS.map((sev, i) => (
                        <option key={i} value={sev}>{sev}</option>
                      ))}
                    </select>
                  </div>

                  {/* CHỈ ĐỊNH XÉT NGHIỆM TẠI VIỆN */}
                  <div className="mb-3">
                    <label className="doc-q-text-41">
                      Chỉ định xét nghiệm cận lâm sàng tại phòng khám:
                    </label>
                    <div className="doc-q-flex-row-26">
                      {COMMON_TESTS.map((t, idx) => (
                        <label
                          key={idx}
                          className="doc-q-flex-row-27" 
                        >
                          <input
                            type="checkbox"
                            checked={selectedTests.includes(t)}
                            onChange={() => toggleTest(t)}
                          />
                          <span>{t}</span>
                        </label>
                      ))}
                    </div>
                  </div>

                  {/* LỜI DẶN DÒ Y TẾ CHO CHỦ NUÔI */}
                  <div className="mb-4">
                    <label className="doc-q-text-41">
                      Lời dặn dò y tế & Hướng dẫn chuẩn bị trước khi đến viện *
                    </label>
                    <textarea
                      rows={3}
                      className="clean-input-pill doc-q-card-box-24"
                      placeholder="Dặn dò chủ nuôi về cách ly, kiêng cữ xà phòng tắm, đeo loa bảo vệ..."
                      value={doctorAdvice}
                      onChange={(e) => setDoctorAdvice(e.target.value)}
                     
                      required
                    />
                  </div>
                </div>
              </div>

              {/* FOOTER NÚT BẤM */}
              <div className="doc-q-flex-between-10">
                <button
                  type="button"
                  className="btn-filter-pill doc-q-block-7"
                  onClick={() => setShowExamModal(false)}
                >
                  Hủy bỏ
                </button>
                <button
                  type="submit"
                  className="btn-primary-gradient doc-q-flex-row-28"
                  disabled={savingExam}
                >
                  <Send size={15} />
                  <span>{savingExam ? 'Đang lưu...' : 'Lưu kết luận khám'}</span>
                </button>
              </div>
            </form>
          </div>
        </div>
      )}

      {/* 6. MODAL PHÓNG TO ẢNH TỔN THƯƠNG DA ĐỂ BÁC SĨ SOI RÕ BỆNH TÍCH */}
      {zoomedImage && (
        <div
          className="pf-overlay doc-q-flex-between-11"
          onClick={() => setZoomedImage(null)}
        >
          <div className="doc-q-block-8" onClick={(e) => e.stopPropagation()}>
            <img
              src={zoomedImage}
              alt="Ảnh bệnh tích phóng to"
              className="doc-q-card-box-25"
            />
            <button
              type="button"
              onClick={() => setZoomedImage(null)}
              className="doc-q-flex-between-12"
            >
              ✕
            </button>
          </div>
        </div>
      )}
    </div>
  );
}
