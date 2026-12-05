import React, { useEffect, useMemo, useState } from 'react';
import {
  ChevronLeft, ChevronRight, Eye, Search, CalendarCheck, Sparkles,
  CreditCard, QrCode, RefreshCw, Clock, Stethoscope, Plus, Printer, CalendarPlus
} from 'lucide-react';
import CaseDetailModal, { ReviewBadge } from './CaseDetailModal';
import PaymentQrModal from './PaymentQrModal';
import { appointmentService } from '../../services/appointmentService';
import { printHospitalMedicalSlip, printPrescription } from '../../utils/printMedicalSlip';
import '../../styles/profileHistory.css';
import '../../styles/appointmentPortal.css';
import { formatDateVN } from '../../utils/formatDate';

const PAGE_SIZE_OPTIONS = [5, 10, 20];

const HOSPITAL_ADDRESS = '1A Lê Thị Xuyến, quận Thanh Khuê, Đà Nẵng';

/** Tạo dãy số trang gọn: 1 … 4 5 6 … 12 */
function buildPageList(current, total) {
  if (total <= 7) return Array.from({ length: total }, (_, i) => i + 1);
  const pages = new Set([1, total, current - 1, current, current + 1]);
  const sorted = [...pages].filter((p) => p >= 1 && p <= total).sort((a, b) => a - b);
  const out = [];
  sorted.forEach((p, i) => {
    if (i > 0 && p - sorted[i - 1] > 1) out.push('…');
    out.push(p);
  });
  return out;
}

export default function HistoryTab({
  currentUser,
  historyRecords = [],
  loadHistory,
  initialView = 'appointments',
  onGoToBooking,
  onBookFollowUp
}) {
  // Chuyển đổi giữa 2 phân mục: 'appointments' (Lịch sử đặt khám bệnh viện) | 'ai' (Lịch sử quét AI)
  const [activeMode, setActiveMode] = useState(initialView || 'appointments');

  useEffect(() => {
    if (initialView) {
      setActiveMode(initialView);
    }
  }, [initialView]);

  // ================= STATE LỊCH SỬ ĐẶT KHÁM BỆNH VIỆN =================
  const [appointments, setAppointments] = useState([]);
  const [loadingApts, setLoadingApts] = useState(false);
  const [aptKeyword, setAptKeyword] = useState('');
  const [aptStatusFilter, setAptStatusFilter] = useState('all');
  const [activePaymentAppointment, setActivePaymentAppointment] = useState(null);
  const [showPaymentModal, setShowPaymentModal] = useState(false);

  // Lịch tái khám đã đặt cho một ca (cùng bé, gói Tái khám, tạo sau khi ca đó hoàn tất, chưa hủy)
  const findFollowUpBooking = (apt) => {
    const doneAt = apt.completed_at || apt.confirmed_at || apt.created_at || '';
    return appointments.find(a => a.id !== apt.id
      && a.status !== 'cancelled'
      && String(a.service_title || '').startsWith('Tái khám')
      && (apt.pet_id ? a.pet_id === apt.pet_id : a.pet_name === apt.pet_name)
      && String(a.created_at || '') > String(doneAt));
  };

  const bookFollowUp = (apt) => {
    if (!onBookFollowUp) return;
    onBookFollowUp({
      pet: { id: apt.pet_id || '', name: apt.pet_name, species: apt.pet_species },
      service_title: 'Tái khám & điều chỉnh phác đồ da liễu',
      appointment_date: apt.exam?.follow_up_date || '',
      notes: `Tái khám theo hẹn của ${apt.doctor_name || 'bác sĩ'} (phiếu #${apt.id}, chẩn đoán: ${apt.doctor_pre_diagnosis || '—'}).`,
      ai_diagnosis_id: apt.ai_diagnosis_id,
      ai_disease_name: apt.ai_disease_name,
      ai_confidence: apt.ai_confidence,
      ai_image_url: apt.ai_image_url,
      ai_probabilities: apt.ai_probabilities,
      ai_severity: apt.ai_severity
    });
  };

  const loadMyAppointments = async (silent = false) => {
    if (!currentUser?.id) {
      setAppointments([]);
      return;
    }
    if (!silent) setLoadingApts(true);
    try {
      const data = await appointmentService.getMyAppointments(currentUser.id);
      setAppointments(data || []);
    } catch (e) {
      console.warn('Lỗi tải lịch sử đặt khám:', e);
      if (!silent) setAppointments([]);
    } finally {
      setLoadingApts(false);
    }
  };

  useEffect(() => {
    loadMyAppointments();
  }, [currentUser]);

  // Tự cập nhật trạng thái khi còn lịch đang chờ / đang được gọi khám (bác sĩ gọi số, trả kết quả)
  const hasActiveVisit = appointments.some(a => ['pending', 'in_progress', 'no_show'].includes(a.status) && a.payment_status === 'paid');
  useEffect(() => {
    if (!hasActiveVisit || activeMode !== 'appointments') return undefined;
    const timer = setInterval(() => loadMyAppointments(true), 10000);
    return () => clearInterval(timer);
  }, [hasActiveVisit, activeMode, currentUser]);

  const handleCancelAppointment = async (apt) => {
    if (!window.confirm(`Bạn có chắc chắn muốn hủy lịch hẹn khám #${apt.id} (${apt.queue_code || 'STT'}) cho bé "${apt.pet_name}" không?`)) {
      return;
    }
    try {
      await appointmentService.updateStatus(apt.id, 'cancelled');
      await loadMyAppointments();
    } catch (e) {
      alert('Không thể hủy lịch hẹn: ' + e.message);
    }
  };

  // Ngày hôm nay theo giờ máy (YYYY-MM-DD) để chỉ nhắc "đến lượt khám" cho lịch trong ngày
  const todayISO = (() => {
    const d = new Date();
    return `${d.getFullYear()}-${String(d.getMonth() + 1).padStart(2, '0')}-${String(d.getDate()).padStart(2, '0')}`;
  })();

  const filteredAppointments = useMemo(() => {
    const kw = aptKeyword.trim().toLowerCase();
    return appointments.filter((apt) => {
      if (aptStatusFilter !== 'all' && apt.status !== aptStatusFilter) return false;
      if (!kw) return true;
      const hay = `${apt.id || ''} ${apt.queue_code || ''} ${apt.pet_name || ''} ${apt.service_title || ''} ${apt.doctor_name || ''} ${apt.appointment_date || ''} ${formatDateVN(apt.appointment_date)}`.toLowerCase();
      return hay.includes(kw);
    }).sort((a, b) => {
      // Ca đang được gọi vào khám / vừa lỡ lượt luôn nằm trên cùng để chủ nuôi thấy ngay
      const rank = (x) => (x.appointment_date !== todayISO ? 2 : x.status === 'in_progress' ? 0 : x.status === 'no_show' ? 1 : 2);
      return rank(a) - rank(b);
    });
  }, [appointments, aptKeyword, aptStatusFilter, todayISO]);

  // ================= STATE LỊCH SỬ CHẨN ĐOÁN AI =================
  const [page, setPage] = useState(1);
  const [pageSize, setPageSize] = useState(5);
  const [keyword, setKeyword] = useState('');
  const [statusFilter, setStatusFilter] = useState('all');
  const [selectedRecord, setSelectedRecord] = useState(null);

  const filtered = useMemo(() => {
    const kw = keyword.trim().toLowerCase();
    return historyRecords.filter((r) => {
      const status = r.review_status === 'agreed' || r.review_status === 'corrected' ? r.review_status : 'pending';
      if (statusFilter !== 'all' && status !== statusFilter) return false;
      if (!kw) return true;
      const hay = `${r.pets?.name || r.pet_name || ''} ${r.disease_name_vi || ''} ${r.disease_name_en || ''}`.toLowerCase();
      return hay.includes(kw);
    });
  }, [historyRecords, keyword, statusFilter]);

  const totalPages = Math.max(1, Math.ceil(filtered.length / pageSize));

  useEffect(() => setPage(1), [keyword, statusFilter, pageSize]);
  useEffect(() => {
    if (page > totalPages) setPage(totalPages);
  }, [page, totalPages]);

  const start = (page - 1) * pageSize;
  const pageRecords = filtered.slice(start, start + pageSize);

  return (
    <div className="history-section card">
      {/* HEADER CHUNG & CHUYỂN ĐỔI 2 TAB LỊCH SỬ */}
      <div className="card-header flex-between flex-wrap gap-3 hst-tb-block-1">
        <div>
          <h2 className="hst-tb-text-1">
            📜 Lịch sử khám &amp; hồ sơ AI
          </h2>
          <p className="card-subtitle hst-tb-block-2">
            Theo dõi lịch sử đặt lịch khám tại Bệnh viện PawDerm, số thứ tự STT, kết quả Bác sĩ và lịch sử quét AI
          </p>
        </div>

        <div className="hst-tb-flex-row-1">
          <button
            type="button"
            onClick={() => setActiveMode('appointments')}
            className={`hst-tb-flex-row-2 ${activeMode === 'appointments' ? 'is-active' : 'is-inactive'}`}
          >
            <CalendarCheck size={15} />
            <span>🏥 Lịch đặt khám ({appointments.length})</span>
          </button>

          <button
            type="button"
            onClick={() => setActiveMode('ai')}
            className={`hst-tb-flex-row-2 ${activeMode === 'ai' ? 'is-active' : 'is-inactive'}`}
          >
            <Sparkles size={15} />
            <span>🔬 Lịch sử chẩn đoán AI ({historyRecords.length})</span>
          </button>
        </div>
      </div>

      {/* =====================================================================
          PHÂN MỤC 1: LỊCH SỬ ĐẶT LỊCH KHÁM BỆNH VIỆN CỦA KHÁCH HÀNG
      ===================================================================== */}
      {activeMode === 'appointments' ? (
        <div className="appointment-history-panel animate-fadeIn">
          {/* THANH CÔNG CỤ TÌM KIẾM & LỌC LỊCH HẸN */}
          <div className="hs-toolbar hst-tb-flex-between-1">
            <div className="hs-search hst-tb-block-3">
              <Search size={16} />
              <input
                type="text"
                placeholder="Tìm theo mã #APT, số STT, tên bé cưng, dịch vụ hoặc Bác sĩ..."
                value={aptKeyword}
                onChange={(e) => setAptKeyword(e.target.value)}
              />
            </div>

            <div className="hst-tb-flex-row-1">
              <select
                className="custom-select"
                value={aptStatusFilter}
                onChange={(e) => setAptStatusFilter(e.target.value)}
              >
                <option value="all">Tất cả trạng thái ({appointments.length})</option>
                <option value="pending">⏳ Chờ Bác sĩ tiếp nhận</option>
                <option value="in_progress">🔊 Đang gọi vào phòng khám</option>
                <option value="no_show">⚠️ Vắng mặt khi gọi số</option>
                <option value="confirmed">🩺 Đã khám sơ bộ &amp; Có kết quả</option>
                <option value="completed">✅ Đã hoàn thành ca khám</option>
                <option value="cancelled">✕ Đã hủy lịch</option>
              </select>

              <button
                type="button"
                className="btn-outline-action hst-tb-flex-row-3"
                onClick={loadMyAppointments}
              >
                <RefreshCw size={14} />
                <span>Làm mới</span>
              </button>

              {onGoToBooking && (
                <button
                  type="button"
                  onClick={onGoToBooking}
                  className="btn-primary-gradient hst-tb-flex-row-4"
                >
                  <Plus size={15} />
                  <span>Đặt lịch mới</span>
                </button>
              )}
            </div>
          </div>

          {loadingApts ? (
            <div className="text-center py-4">
              <div className="donut-spinner mx-auto mb-2" />
              <p className="hst-tb-text-2">Đang tải lịch sử đặt khám của bạn...</p>
            </div>
          ) : filteredAppointments.length === 0 ? (
            <div className="text-center p-4 hst-tb-card-box-1">
              <div className="hst-tb-text-3">🐾🗓️</div>
              <h4 className="hst-tb-text-4">
                {appointments.length === 0 ? 'Bạn chưa có lịch sử đặt khám nào' : 'Không tìm thấy lịch hẹn phù hợp'}
              </h4>
              <p className="hst-tb-text-5">
                Khi bạn đặt lịch khám tại mục <strong>Đặt lịch khám Bệnh viện</strong>, toàn bộ phiếu hẹn, mã số thứ tự STT và kết quả khám từ Bác sĩ sẽ hiển thị tại đây.
              </p>
              {onGoToBooking && (
                <button
                  type="button"
                  onClick={onGoToBooking}
                  className="btn-primary-gradient hst-tb-text-6"
                >
                  + Đặt lịch khám ngay
                </button>
              )}
            </div>
          ) : (
            <div className="hst-tb-flex-row-5">
              {filteredAppointments.map((apt) => (
                <div
                  key={apt.id}
                  className={`card appointment-item-card animate-fadeIn hst-tb-card-box-2 card-status-${apt.status || 'pending'}`}
                >
                  {/* HEADER THẺ LỊCH HẸN & THANH TOÁN VIETQR */}
                  <div className="flex-between mb-2 flex-wrap gap-2">
                    <div className="hst-tb-flex-row-1">
                      <span className="hst-tb-flex-row-6">
                        🎟️ {apt.queue_code || `STT-${String(apt.queue_number || 1).padStart(2, '0')}`}
                      </span>
                      <span className="hst-tb-text-7">
                        #{apt.id}
                      </span>
                      <span className="hst-tb-text-8">🐾</span>
                      <strong>{apt.pet_name}</strong>
                      <span className="hst-tb-text-9">({apt.pet_species})</span>
                    </div>

                    <div className="hst-tb-flex-row-7">
                      {/* TRẠNG THÁI THANH TOÁN VIETQR */}
                      {apt.payment_status === 'paid' ? (
                        <span
                          className="hst-tb-flex-row-8"
                        >
                          <CreditCard size={12} />
                          <span>Đã thanh toán ({(apt.payment_amount || 200000).toLocaleString('vi-VN')}đ)</span>
                        </span>
                      ) : apt.status !== 'cancelled' && apt.payment_status === 'expired' ? (
                        <button
                          type="button"
                          onClick={() => {
                            setActivePaymentAppointment(apt);
                            setShowPaymentModal(true);
                          }}
                          className="hst-tb-flex-row-9"
                          title="Bấm để tạo lại mã QR và gia hạn 10 phút"
                        >
                          <RefreshCw size={12} />
                          <span>QR hết hạn (Tạo lại)</span>
                        </button>
                      ) : apt.status !== 'cancelled' ? (
                        <button
                          type="button"
                          onClick={() => {
                            setActivePaymentAppointment(apt);
                            setShowPaymentModal(true);
                          }}
                          className="hst-tb-flex-row-10"
                          title="Bấm để mở mã VietQR thanh toán 10 phút"
                        >
                          <QrCode size={12} />
                          <span>Quét QR ({(apt.payment_amount || 200000).toLocaleString('vi-VN')}đ)</span>
                        </button>
                      ) : null}

                      {/* TRẠNG THÁI KHÁM BỆNH */}
                      <span
                        className={`hst-tb-card-box-3 pill-status-${apt.status || 'pending'}`}
                      >
                        {apt.status === 'confirmed'
                          ? '🩺 Đã khám sơ bộ'
                          : apt.status === 'completed'
                            ? '✅ Đã hoàn thành'
                            : apt.status === 'cancelled'
                              ? '✕ Đã hủy lịch'
                              : apt.status === 'in_progress'
                                ? '🔊 Đang gọi khám'
                                : apt.status === 'no_show'
                                  ? '⚠️ Vắng mặt'
                                  : '⏳ Chờ Bác sĩ'}
                      </span>

                      {apt.status === 'pending' && (
                        <button
                          type="button"
                          onClick={() => handleCancelAppointment(apt)}
                          className="hst-tb-btn-box-1"
                          title="Hủy lịch hẹn khám chưa tiếp nhận"
                        >
                          ✕ Hủy lịch
                        </button>
                      )}
                    </div>
                  </div>

                  <div className="hst-tb-text-10">
                    {apt.service_title}
                  </div>

                  {apt.ai_disease_name && (
                    <div className="hst-tb-flex-row-11">
                      {apt.ai_image_url ? (
                        <img src={apt.ai_image_url} alt="Ảnh AI" className="hst-tb-card-box-4" />
                      ) : (
                        <span className="hst-tb-text-11">🔬</span>
                      )}
                      <div className="hst-tb-block-4">
                        <span className="hst-tb-text-12">✓ Đã đính kèm kết quả quét AI: </span>
                        <strong>{apt.ai_disease_name}</strong> {apt.ai_confidence > 0 ? `(${apt.ai_confidence}%)` : ''}
                      </div>
                    </div>
                  )}

                  <div className="hst-tb-grid-1">
                    <div>📅 Ngày khám: <strong className="hst-tb-text-13">{formatDateVN(apt.appointment_date)}</strong></div>
                    <div>⏰ Khung giờ: <strong className="hst-tb-text-13">{apt.appointment_time}</strong></div>
                    <div>🩺 Bác sĩ: <strong className="hst-tb-text-13">{apt.doctor_name || 'BS. CKII Nguyễn Thị Mai Hương'}</strong></div>
                    <div>📍 Địa điểm: <span>{apt.hospital_address || HOSPITAL_ADDRESS}</span></div>
                  </div>

                  {apt.notes && (
                    <div className="hst-tb-card-box-5">
                      <strong>Mô tả triệu chứng của bạn:</strong> {apt.notes}
                    </div>
                  )}

                  {/* KẾT QUẢ KHÁM SƠ BỘ CỦA BÁC SĨ */}
                  {apt.status === 'in_progress' && apt.appointment_date === todayISO && (
                    <div className="hst-called-banner" role="status">
                      <span className="hst-called-icon">📢</span>
                      <div>
                        <strong>Đến lượt khám {apt.queue_code}!</strong>
                        <span>Mời chủ nuôi đưa bé {apt.pet_name} vào phòng khám. Kết quả sẽ hiện tại đây ngay khi bác sĩ hoàn tất.</span>
                      </div>
                    </div>
                  )}
                  {apt.status === 'no_show' && apt.appointment_date === todayISO && (
                    <div className="hst-called-banner missed" role="status">
                      <span className="hst-called-icon">⚠️</span>
                      <div>
                        <strong>Bạn đã lỡ lượt gọi {apt.queue_code}</strong>
                        <span>Vui lòng báo quầy tiếp đón khi đến nơi để bác sĩ gọi lại, số thứ tự của bạn vẫn được giữ.</span>
                      </div>
                    </div>
                  )}

                  {/* Kết quả chỉ gửi về khi bác sĩ đã HOÀN TẤT ca khám (bản nháp không hiển thị cho khách) */}
                  {(apt.status === 'completed' || apt.status === 'confirmed') && apt.doctor_pre_diagnosis ? (
                    <div
                      className="doctor-pre-diagnosis-box animate-fadeIn hst-tb-card-box-6"
                    >
                      <div className="hst-tb-flex-row-12">
                        <Stethoscope size={16} />
                        <span>KẾT QUẢ KHÁM &amp; CHẨN ĐOÁN CỦA BÁC SĨ</span>
                        <button
                          type="button"
                          onClick={() => printHospitalMedicalSlip(apt)}
                          className="btn-export-pdf compact"
                          title="In hoặc lưu PDF Phiếu kết quả khám & Chỉ định của Bác sĩ"
                        >
                          <Printer size={13} />
                          <span>In phiếu kết quả khám</span>
                        </button>
                      </div>

                      <div className="hst-tb-text-14">
                        <span className="hst-tb-text-15">Chuyên gia phụ trách:</span>{' '}
                        <strong>{apt.doctor_name || 'BS. CKII Nguyễn Thị Mai Hương'}</strong>
                      </div>

                      <div className="hst-tb-text-14">
                        <span className="hst-tb-text-15">Kết luận bệnh lâm sàng:</span>{' '}
                        <strong className="hst-tb-text-16">
                          🎯 {apt.doctor_pre_diagnosis}
                        </strong>
                      </div>

                      <div className="hst-tb-text-17">
                        <span className="hst-tb-text-15">Mức độ đánh giá:</span>{' '}
                        <span className="badge-pill hst-tb-card-box-7">
                          {apt.severity_level || 'Cần theo dõi'}
                        </span>
                      </div>

                      {apt.doctor_advice && (
                        <div className="hst-tb-card-box-8">
                          <strong className="hst-tb-text-18">💡 Lời dặn &amp; Hướng dẫn điều trị:</strong>{' '}
                          {apt.doctor_advice}
                        </div>
                      )}

                      {(apt.exam?.prescriptions || []).length > 0 && (
                        <div className="hst-tb-card-box-8">
                          <strong className="hst-tb-text-18">💊 Đơn thuốc:</strong>
                          <ol style={{ margin: '4px 0 0 18px', padding: 0 }}>
                            {apt.exam.prescriptions.map((rx, i) => (
                              <li key={i}>
                                <strong>{rx.drug}</strong>
                                {[rx.dosage, rx.usage, rx.days ? `${rx.days} ngày` : ''].filter(Boolean).length > 0 && ` — ${[rx.dosage, rx.usage, rx.days ? `${rx.days} ngày` : ''].filter(Boolean).join(', ')}`}
                              </li>
                            ))}
                          </ol>
                          <button
                            type="button"
                            onClick={() => printPrescription(apt)}
                            className="btn-export-pdf compact"
                            style={{ marginTop: 6 }}
                          >
                            <Printer size={13} />
                            <span>In đơn thuốc</span>
                          </button>
                        </div>
                      )}

                      {apt.exam?.follow_up_date && (() => {
                        const booked = findFollowUpBooking(apt);
                        return (
                          <div className="hst-followup">
                            <div>
                              <span className="hst-tb-text-15">📅 Hẹn tái khám:</span>{' '}
                              <strong>{formatDateVN(apt.exam.follow_up_date)}</strong>
                              {apt.exam.follow_up_note ? ` — ${apt.exam.follow_up_note}` : ''}
                            </div>
                            {booked ? (
                              <span className="hst-followup-booked">
                                ✓ Đã đặt lịch tái khám {booked.queue_code} · {formatDateVN(booked.appointment_date)} ({booked.appointment_time})
                              </span>
                            ) : onBookFollowUp ? (
                              <button type="button" className="hst-followup-btn" onClick={() => bookFollowUp(apt)}>
                                <CalendarPlus size={14} /> Đặt lịch tái khám
                              </button>
                            ) : null}
                          </div>
                        );
                      })()}
                    </div>
                  ) : apt.status !== 'cancelled' && (apt.status === 'pending' || apt.appointment_date !== todayISO) ? (
                    <div className="hst-tb-flex-row-13">
                      <Clock size={14} />
                      <span>Bác sĩ đang tiếp nhận phiếu hẹn và sẽ gửi kết quả khám sơ bộ cho bạn tại đây...</span>
                    </div>
                  ) : null}
                </div>
              ))}
            </div>
          )}

          {/* MODAL QUÉT LẠI QR NGAY TRONG TRANG LỊCH SỬ */}
          <PaymentQrModal
            isOpen={showPaymentModal}
            appointment={activePaymentAppointment}
            onClose={() => setShowPaymentModal(false)}
            onPaymentSuccess={() => {
              loadMyAppointments();
            }}
          />
        </div>
      ) : (
        /* =====================================================================
           PHÂN MỤC 2: LỊCH SỬ QUÉT & CHẨN ĐOÁN AI (BẢNG CA BỆNH)
        ===================================================================== */
        <div className="ai-history-panel animate-fadeIn">
          {/* THANH CÔNG CỤ: TÌM KIẾM + LỌC */}
          <div className="hs-toolbar">
            <div className="hs-search">
              <Search size={16} />
              <input
                id="history-search"
                type="text"
                placeholder="Tìm theo tên bé hoặc tên bệnh..."
                value={keyword}
                onChange={(e) => setKeyword(e.target.value)}
              />
            </div>
            <div className="hst-tb-flex-row-14">
              <select id="history-status-filter" className="custom-select" value={statusFilter} onChange={(e) => setStatusFilter(e.target.value)}>
                <option value="all">Tất cả trạng thái</option>
                <option value="pending">⏳ Chờ duyệt</option>
                <option value="agreed">✓ Bác sĩ đồng ý</option>
                <option value="corrected">✏️ Bác sĩ đã sửa</option>
              </select>
              <button className="btn-outline-action" onClick={loadHistory}>Làm mới</button>
            </div>
          </div>

          <div className="history-table-wrapper mt-3">
            <table className="custom-table hs-table">
              <thead>
                <tr>
                  <th>Ảnh chụp</th>
                  <th>Thú cưng</th>
                  <th>Kết quả AI</th>
                  <th>Độ tin cậy</th>
                  <th>Thẩm định bác sĩ</th>
                  <th>Thời gian</th>
                  <th></th>
                </tr>
              </thead>
              <tbody>
                {pageRecords.length === 0 ? (
                  <tr>
                    <td colSpan="7" className="text-center py-4">
                      {historyRecords.length === 0 ? 'Chưa có lịch sử chẩn đoán AI nào.' : 'Không tìm thấy ca bệnh phù hợp với bộ lọc.'}
                    </td>
                  </tr>
                ) : (
                  pageRecords.map((rec, i) => (
                    <tr
                      key={rec.id || i}
                      className="hs-row"
                      onClick={() => setSelectedRecord(rec)}
                      tabIndex={0}
                      onKeyDown={(e) => e.key === 'Enter' && setSelectedRecord(rec)}
                      title="Bấm để xem chi tiết ca bệnh"
                    >
                      <td>
                        {rec.image_url ? (
                          <img src={rec.image_url} alt="Tổn thương" className="table-thumb" />
                        ) : (
                          <span className="table-thumb-placeholder">🐾</span>
                        )}
                      </td>
                      <td>
                        <strong>{rec.pets?.name || rec.pet_name || 'Bé cưng'}</strong>
                        <div className="text-muted small">{rec.pets?.species || rec.species || 'Chó/Mèo'}</div>
                      </td>
                      <td>
                        <strong className="text-primary">{rec.disease_name_vi}</strong>
                        <div className="text-muted small">{rec.disease_name_en}</div>
                      </td>
                      <td>
                        <span className="badge-confidence">{Number(rec.confidence || 0).toFixed(1)}%</span>
                      </td>
                      <td><ReviewBadge rec={rec} /></td>
                      <td className="text-muted small">
                        {rec.created_at ? new Date(rec.created_at).toLocaleDateString('vi-VN') : 'Gần đây'}
                      </td>
                      <td>
                        <span className="hs-view-btn"><Eye size={14} /> Xem</span>
                      </td>
                    </tr>
                  ))
                )}
              </tbody>
            </table>
          </div>

          {/* PHÂN TRANG */}
          {filtered.length > 0 && (
            <div className="hs-pagination">
              <div className="hs-page-info">
                Hiển thị <strong>{start + 1}–{Math.min(start + pageSize, filtered.length)}</strong> / {filtered.length} ca bệnh
                <select className="hs-page-size" value={pageSize} onChange={(e) => setPageSize(Number(e.target.value))} aria-label="Số dòng mỗi trang">
                  {PAGE_SIZE_OPTIONS.map((n) => <option key={n} value={n}>{n} / trang</option>)}
                </select>
              </div>
              <div className="hs-pages">
                <button type="button" className="hs-page-btn" disabled={page === 1} onClick={() => setPage(page - 1)} aria-label="Trang trước">
                  <ChevronLeft size={16} />
                </button>
                {buildPageList(page, totalPages).map((p, i) =>
                  p === '…' ? (
                    <span key={`gap-${i}`} className="hs-page-gap">…</span>
                  ) : (
                    <button key={p} type="button" className={`hs-page-btn ${p === page ? 'active' : ''}`} onClick={() => setPage(p)}>
                      {p}
                    </button>
                  )
                )}
                <button type="button" className="hs-page-btn" disabled={page === totalPages} onClick={() => setPage(page + 1)} aria-label="Trang sau">
                  <ChevronRight size={16} />
                </button>
              </div>
            </div>
          )}

          {selectedRecord && <CaseDetailModal record={selectedRecord} onClose={() => setSelectedRecord(null)} />}
        </div>
      )}
    </div>
  );
}
