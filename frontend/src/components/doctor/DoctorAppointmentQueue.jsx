import React, { useState, useEffect, useMemo } from 'react';
import {
  RefreshCw, Sparkles, CreditCard, Play, Maximize2, Stethoscope, Printer, FileText,
  DoorOpen, UserX, RotateCcw, Eye
} from 'lucide-react';
import { appointmentService } from '../../services/appointmentService';
import { printHospitalMedicalSlip, printPrescription } from '../../utils/printMedicalSlip';
import '../../styles/doctorPortal.css';
import '../../styles/doctorExam.css';
import { formatDateVN } from '../../utils/formatDate';

// Ngày theo giờ máy (YYYY-MM-DD), tránh lệch ngày do toISOString() dùng giờ UTC
function localISODate(offsetDays = 0) {
  const d = new Date();
  d.setDate(d.getDate() + offsetDays);
  const pad = (n) => String(n).padStart(2, '0');
  return `${d.getFullYear()}-${pad(d.getMonth() + 1)}-${pad(d.getDate())}`;
}

export default function DoctorAppointmentQueue({ onOpenExam }) {
  const [appointments, setAppointments] = useState([]);
  const [queueSummary, setQueueSummary] = useState(null);
  const [loading, setLoading] = useState(false);

  // Bộ lọc
  const [selectedDate, setSelectedDate] = useState(() => localISODate(0));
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
  const [statusFilter, setStatusFilter] = useState('all'); // 'all' | 'pending' | 'in_progress' | 'no_show' | 'completed'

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
  const todayStr = useMemo(() => localISODate(0), []);
  const tomorrowStr = useMemo(() => localISODate(1), []);

  useEffect(() => {
    loadAppointments();
  }, [selectedDate, dateFilterMode, selectedSlot]);

  // Lọc trạng thái ngay trên giao diện để các bộ đếm (Tất cả / Đang chờ / ...) luôn tính trên toàn ca trực
  const visibleAppointments = statusFilter === 'all'
    ? appointments
    : appointments.filter(a => (statusFilter === 'completed'
      ? a.status === 'completed' || a.status === 'confirmed'
      : a.status === statusFilter));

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

  // Bác sĩ bấm gọi ca tiếp theo vào phòng khám (STT nhỏ nhất đang chờ)
  const handleCallNextPatient = async () => {
    const pendingList = appointments.filter(a => a.status === 'pending');
    if (pendingList.length === 0) {
      alert('Hiện không còn bệnh nhân nào đang chờ trong danh sách này!');
      return;
    }
    await handleCallPatient(pendingList[0]);
  };

  // Gọi một bệnh nhân vào phòng khám rồi mở ngay hồ sơ khám
  const handleCallPatient = async (apt) => {
    const inRoom = appointments.find(a => a.status === 'in_progress' && a.id !== apt.id);
    if (inRoom && !window.confirm(
      `Bé "${inRoom.pet_name}" (${inRoom.queue_code}) vẫn đang trong phòng khám và chưa hoàn tất.\n\nVẫn gọi ${apt.queue_code} - bé "${apt.pet_name}" vào khám?`
    )) return;
    try {
      await appointmentService.callPatient(apt.id);
      if (onOpenExam) onOpenExam(apt.id);
      else loadAppointments();
    } catch (e) {
      alert('Lỗi: ' + e.message);
    }
  };

  // Bệnh nhân không có mặt khi gọi số -> đánh dấu vắng mặt, gọi số kế tiếp
  const handleNoShow = async (apt) => {
    if (!window.confirm(`Đánh dấu ${apt.queue_code} - bé "${apt.pet_name}" vắng mặt? Có thể gọi lại sau.`)) return;
    try {
      await appointmentService.updateStatus(apt.id, 'no_show');
      loadAppointments();
    } catch (e) {
      alert('Lỗi: ' + e.message);
    }
  };

  // Chủ nuôi quay lại -> đưa về hàng chờ, giữ nguyên số thứ tự
  const handleRequeue = async (apt) => {
    try {
      await appointmentService.updateStatus(apt.id, 'pending');
      loadAppointments();
    } catch (e) {
      alert('Lỗi: ' + e.message);
    }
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
            Gọi bệnh nhân theo <strong>số thứ tự</strong> → khám tại <strong>Phòng khám</strong> (hỏi bệnh, khám, xét nghiệm, chẩn đoán, kê đơn) → <strong>hoàn tất và in phiếu</strong>.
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
                Hôm nay ({formatDateVN(todayStr)})
              </button>
              <button
                type="button"
                className={`btn-filter-pill ${dateFilterMode === 'tomorrow' ? 'active' : ''}`}
                onClick={() => handleDateModeChange('tomorrow')}
              >
                Ngày mai ({formatDateVN(tomorrowStr)})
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
                className={`btn-filter-pill ${statusFilter === 'no_show' ? 'active' : ''}`}
                onClick={() => setStatusFilter('no_show')}
              >
                Vắng mặt ({appointments.filter(a => a.status === 'no_show').length})
              </button>
              <button
                type="button"
                className={`btn-filter-pill ${statusFilter === 'completed' ? 'active' : ''}`}
                onClick={() => setStatusFilter('completed')}
              >
                ✅ Hoàn tất ({appointments.filter(a => a.status === 'completed' || a.status === 'confirmed').length})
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
      ) : visibleAppointments.length === 0 ? (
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
          {visibleAppointments.map((apt, index) => {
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
                        : apt.status === 'no_show'
                        ? '✕ Vắng mặt'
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
                        {apt.doctor_advice && (
                          <div className="doc-q-text-32">
                            "{apt.doctor_advice}"
                          </div>
                        )}
                      </div>
                    ) : (
                      <div className="doc-q-text-33">
                        {isCurrentCalling ? 'Đang khám — mở Phòng khám để tiếp tục ghi hồ sơ.' : 'Chưa khám. Bấm "Gọi vào khám" khi đến lượt.'}
                      </div>
                    )}
                  </div>
                </div>

                {/* DÒNG 3: CÁC NÚT THAO TÁC CỦA BÁC SĨ (theo trạng thái ca khám) */}
                <div className="doc-q-flex-between-6">
                  {(apt.status === 'pending' || apt.status === 'no_show') && (
                    <button
                      type="button"
                      className="btn-primary-gradient doc-q-flex-row-22"
                      onClick={() => handleCallPatient(apt)}
                    >
                      <Play size={15} />
                      <span>{apt.status === 'no_show' ? 'Gọi lại vào khám' : 'Gọi vào khám'}</span>
                    </button>
                  )}

                  {isCurrentCalling && (
                    <button
                      type="button"
                      className="btn-primary-gradient doc-q-flex-row-22"
                      onClick={() => onOpenExam && onOpenExam(apt.id)}
                    >
                      <DoorOpen size={15} />
                      <span>Tiếp tục khám</span>
                    </button>
                  )}

                  {(apt.status === 'completed' || apt.status === 'confirmed') && (
                    <>
                      <button
                        type="button"
                        className="btn-filter-pill"
                        onClick={() => onOpenExam && onOpenExam(apt.id)}
                      >
                        <Eye size={14} />
                        <span>Xem bệnh án</span>
                      </button>
                      <button
                        type="button"
                        className="btn-export-pdf compact"
                        onClick={() => printHospitalMedicalSlip(apt)}
                        title="In phiếu kết quả khám"
                      >
                        <Printer size={14} />
                        <span>In phiếu khám</span>
                      </button>
                      {((apt.exam?.prescriptions || []).length > 0 || apt.doctor_prescription_notes) && (
                        <button
                          type="button"
                          className="btn-export-pdf compact"
                          onClick={() => printPrescription(apt)}
                          title="In đơn thuốc"
                        >
                          <FileText size={14} />
                          <span>In đơn thuốc</span>
                        </button>
                      )}
                    </>
                  )}

                  {(apt.status === 'pending' || isCurrentCalling) && (
                    <button
                      type="button"
                      className="btn-filter-pill dq-btn-noshow"
                      onClick={() => handleNoShow(apt)}
                      title="Chủ nuôi không có mặt khi gọi số"
                    >
                      <UserX size={14} />
                      <span>Vắng mặt</span>
                    </button>
                  )}

                  {apt.status === 'no_show' && (
                    <button
                      type="button"
                      className="btn-filter-pill"
                      onClick={() => handleRequeue(apt)}
                      title="Đưa về hàng chờ, giữ nguyên số thứ tự"
                    >
                      <RotateCcw size={14} />
                      <span>Đưa về hàng chờ</span>
                    </button>
                  )}
                </div>
              </div>
            );
          })}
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
