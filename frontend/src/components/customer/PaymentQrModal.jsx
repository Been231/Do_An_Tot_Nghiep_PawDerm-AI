import React, { useState, useEffect, useRef } from 'react';
import {
  QrCode, Clock, CheckCircle2, AlertTriangle, Copy, Check,
  Zap, X, ShieldCheck, Sparkles, ArrowRight, Building, Smartphone
} from 'lucide-react';
import { appointmentService } from '../../services/appointmentService';
import '../../styles/appointmentPortal.css';
import { formatDateVN } from '../../utils/formatDate';
import { printPaymentReceipt } from '../../utils/printMedicalSlip';

export default function PaymentQrModal(props) {
  const { isOpen, appointment } = props;
  if (!isOpen || !appointment) return null;
  // key theo mã lịch hẹn: đổi lịch (VD đặt gói khác) -> reset toàn bộ trạng thái QR
  return <PaymentQrModalContent key={appointment.id} {...props} />;
}

function PaymentQrModalContent({
  appointment,
  onClose,
  onPaymentSuccess,
  onCancelled
}) {
  const isAptCancelled = appointment.status === 'cancelled' || appointment.payment_status === 'expired';
  const [remainingSeconds, setRemainingSeconds] = useState(600);
  const [isExpired, setIsExpired] = useState(isAptCancelled);
  const [isPaid, setIsPaid] = useState(appointment.payment_status === 'paid');
  const [copiedField, setCopiedField] = useState(null);
  const [loadingCancel, setLoadingCancel] = useState(false);
  const [loadingSimulate, setLoadingSimulate] = useState(false);
  const [qrUrl, setQrUrl] = useState(appointment.payment_qr_url || '');

  const pollingRef = useRef(null);
  const timerRef = useRef(null);

  const amount = appointment.payment_amount || 200000;
  // Số tiền thực sự chuyển khoản theo mã QR (chế độ test có thể nhỏ hơn giá gói)
  const qrAmount = appointment.qr_amount || amount;
  const isTestPayment = !!appointment.is_test_payment && qrAmount !== amount;
  const memo = appointment.payment_memo || `PAWDERM ${appointment.id}`;
  const bankInfo = appointment.bank_info || {
    bank_id: 'OCB',
    account_no: '0795477302',
    account_name: 'BENH VIEN THU Y PAWDERM'
  };
  const fallbackQrUrl = `https://qr.sepay.vn/img?acc=${encodeURIComponent(bankInfo.account_no)}&bank=${encodeURIComponent(bankInfo.bank_id)}&amount=${qrAmount}&des=${encodeURIComponent(memo)}&template=compact`;

  // 1. Tính toán thời gian còn lại ban đầu (xử lý chuẩn múi giờ UTC từ Railway vs UTC+7 Việt Nam)
  useEffect(() => {
    setQrUrl(appointment.payment_qr_url || fallbackQrUrl);
    if (appointment.payment_status === 'paid') {
      setIsPaid(true);
      setIsExpired(false);
      return;
    }
    if (appointment.status === 'cancelled' || appointment.payment_status === 'expired') {
      setIsExpired(true);
      setRemainingSeconds(0);
      return;
    }

    const calculateRemaining = () => {
      if (typeof appointment.remaining_seconds === 'number') {
        return Math.max(0, appointment.remaining_seconds);
      }
      if (!appointment.payment_qr_expires_at) return 600;
      const raw = String(appointment.payment_qr_expires_at).trim();
      const hasTz = /[zZ]|[+-]\d{2}:?\d{2}$/.test(raw);
      const expUtc = new Date(hasTz ? raw : `${raw}Z`).getTime();
      const expLocal = new Date(raw).getTime();
      const nowTime = Date.now();
      const diffUtc = Math.floor((expUtc - nowTime) / 1000);
      const diffLocal = Math.floor((expLocal - nowTime) / 1000);
      // Chọn giá trị nằm trong khung hợp lệ [1..660s] (phòng trường hợp server chạy UTC hoặc local VN)
      if (diffUtc > 0 && diffUtc <= 660) return diffUtc;
      if (diffLocal > 0 && diffLocal <= 660) return diffLocal;
      return Math.max(0, Math.max(diffUtc, diffLocal));
    };

    const initialDiff = calculateRemaining();
    setRemainingSeconds(initialDiff);
    setIsExpired(initialDiff <= 0);

    if (initialDiff <= 0) {
      return;
    }

    // Đếm ngược mỗi 1 giây
    timerRef.current = setInterval(() => {
      setRemainingSeconds((prev) => {
        if (prev <= 1) {
          clearInterval(timerRef.current);
          setIsExpired(true);
          return 0;
        }
        return prev - 1;
      });
    }, 1000);

    return () => {
      if (timerRef.current) clearInterval(timerRef.current);
    };
  }, [appointment]);

  // Hết 10 phút -> báo màn hình cha tải lại (backend đã tự hủy lịch, giải phóng chỗ)
  useEffect(() => {
    if (isExpired && !isAptCancelled && onCancelled) {
      onCancelled(appointment.id);
    }
  }, [isExpired]);

  // 2. Tự động thăm dò (polling) trạng thái thanh toán từ backend mỗi 2.5s
  useEffect(() => {
    if (isPaid || isExpired) {
      if (pollingRef.current) clearInterval(pollingRef.current);
      return;
    }

    const checkStatus = async () => {
      try {
        const res = await appointmentService.getPaymentStatus(appointment.id);
        if (res?.payment_status === 'paid') {
          setIsPaid(true);
          if (pollingRef.current) clearInterval(pollingRef.current);
          if (timerRef.current) clearInterval(timerRef.current);
          if (onPaymentSuccess) {
            onPaymentSuccess(appointment.id);
          }
        } else if (res?.is_expired || res?.is_cancelled) {
          // Quá 10 phút -> backend đã tự hủy lịch, dừng hiển thị QR
          setIsExpired(true);
          setRemainingSeconds(0);
          if (pollingRef.current) clearInterval(pollingRef.current);
          if (timerRef.current) clearInterval(timerRef.current);
          if (onCancelled) onCancelled(appointment.id);
        } else if (typeof res?.remaining_seconds === 'number' && res.remaining_seconds > 0) {
          setRemainingSeconds(res.remaining_seconds);
          setIsExpired(false);
          if (res.payment_qr_url) setQrUrl(res.payment_qr_url);
        }
      } catch (err) {
        console.warn('Polling payment status error:', err);
      }
    };

    // Kiểm tra ngay khi mở modal
    checkStatus();

    // Thăm dò định kỳ mỗi 2.5 giây
    pollingRef.current = setInterval(checkStatus, 2500);

    return () => {
      if (pollingRef.current) clearInterval(pollingRef.current);
    };
  }, [appointment.id, isPaid, isExpired]);

  // Khách tự hủy lịch hẹn chưa thanh toán (giải phóng chỗ ngay, QR không còn hiệu lực)
  const handleCancelAppointment = async () => {
    if (!window.confirm(`Bạn có chắc muốn hủy lịch hẹn #${appointment.id} cho bé "${appointment.pet_name}"? Mã QR sẽ không còn hiệu lực.`)) {
      return;
    }
    setLoadingCancel(true);
    try {
      await appointmentService.updateStatus(appointment.id, 'cancelled');
      if (timerRef.current) clearInterval(timerRef.current);
      if (pollingRef.current) clearInterval(pollingRef.current);
      if (onCancelled) onCancelled(appointment.id);
      onClose();
    } catch (err) {
      alert('Không thể hủy lịch hẹn: ' + err.message);
    } finally {
      setLoadingCancel(false);
    }
  };

  // Kích hoạt mô phỏng thanh toán Demo Test (dành cho bảo vệ đồ án tốt nghiệp)
  const handleSimulatePayment = async () => {
    setLoadingSimulate(true);
    try {
      await appointmentService.simulatePayment(appointment.id);
      setIsPaid(true);
      setIsExpired(false);
      if (timerRef.current) clearInterval(timerRef.current);
      if (pollingRef.current) clearInterval(pollingRef.current);
      if (onPaymentSuccess) {
        onPaymentSuccess(appointment.id);
      }
    } catch (err) {
      alert('Lỗi demo test: ' + err.message);
    } finally {
      setLoadingSimulate(false);
    }
  };

  const copyToClipboard = (text, fieldName) => {
    navigator.clipboard.writeText(text);
    setCopiedField(fieldName);
    setTimeout(() => setCopiedField(null), 2000);
  };

  // Format thời gian MM:SS
  const formatTime = (seconds) => {
    const mins = Math.floor(seconds / 60);
    const secs = seconds % 60;
    return `${String(mins).padStart(2, '0')}:${String(secs).padStart(2, '0')}`;
  };

  // Tính phần trăm thời gian còn lại (10 phút = 600s)
  const progressPercent = Math.min(100, Math.max(0, (remainingSeconds / 600) * 100));

  return (
    <div
      className="modal-overlay qr-md-flex-between-1"
     
      onClick={(e) => {
        if (e.target === e.currentTarget) onClose();
      }}
    >
      <div
        className="modal-content animate-scaleUp qr-md-card-box-1"
      >
        {/* NÚT ĐÓNG MODAL */}
        <button
          onClick={onClose}
          className="qr-md-flex-between-2"
          title="Đóng cửa sổ"
        >
          <X size={18} />
        </button>

        {/* ===================== TRƯỜNG HỢP 1: THANH TOÁN THÀNH CÔNG ===================== */}
        {isPaid ? (
          <div className="qr-md-block-1">
            <div
              className="qr-md-flex-between-3"
            >
              <CheckCircle2 size={48} strokeWidth={2.5} />
            </div>

            <span
              className="qr-md-card-box-2"
            >
              🎉 GIAO DỊCH THÀNH CÔNG
            </span>

            <h3 className="qr-md-text-1">
              Đã thanh toán thành công!
            </h3>

            <p className="qr-md-text-2">
              Hệ thống đã tự động ghi nhận chuyển khoản cho bé <strong>"{appointment.pet_name}"</strong>. Ca khám đã được chuyển đến Bác sĩ chuyên khoa để tiếp nhận và khám sơ bộ.
            </p>

            {/* THẺ TỔNG KẾT GIAO DỊCH */}
            <div
              className="qr-md-card-box-3"
            >
              <div className="qr-md-flex-between-4">
                <span className="qr-md-text-3">Mã lịch hẹn:</span>
                <strong className="qr-md-text-4">#{appointment.id}</strong>
              </div>
              <div className="qr-md-flex-between-4">
                <span className="qr-md-text-3">Dịch vụ khám:</span>
                <strong>{appointment.service_title}</strong>
              </div>
              <div className="qr-md-flex-between-4">
                <span className="qr-md-text-3">Khung giờ khám:</span>
                <strong>{appointment.appointment_time} · {formatDateVN(appointment.appointment_date)}</strong>
              </div>
              <div className="qr-md-flex-between-5">
                <span className="qr-md-text-3">Số tiền đã thanh toán:</span>
                <strong className="qr-md-text-5">
                  {qrAmount.toLocaleString('vi-VN')} VNĐ
                  {isTestPayment && (
                    <span className="qr-md-test-badge">TEST · gói {amount.toLocaleString('vi-VN')}đ</span>
                  )}
                </strong>
              </div>
            </div>

            <button
              type="button"
              onClick={() => printPaymentReceipt({
                ...appointment,
                payment_status: 'paid',
                paid_at: appointment.paid_at || new Date().toISOString()
              })}
              className="btn-outline-action qr-md-btn-box-1 qr-md-receipt-btn"
            >
              🧾 Xem / In biên lai
            </button>
            <button
              onClick={onClose}
              className="btn-primary-gradient qr-md-btn-box-1"
            >
              Hoàn tất và xem lịch hẹn
            </button>
          </div>
        ) : (
          /* ===================== TRƯỜNG HỢP 2: ĐANG CHỜ THANH TOÁN HOẶC ĐÃ HẾT HẠN ===================== */
          <div className="qr-md-block-2">
            {/* TIÊU ĐỀ MODAL */}
            <div className="qr-md-block-3">
              <div className="qr-md-flex-row-1">
                <QrCode size={22} />
                <h3 className="qr-md-text-6">
                  Thanh toán VietQR
                </h3>
              </div>
              <p className="qr-md-text-7">
                Quét mã QR bằng ứng dụng ngân hàng bất kỳ để xác nhận lịch khám ngay lập tức
              </p>
            </div>

            {/* THANH ĐẾM NGƯỢC THỜI GIAN THỰC (10 PHÚT) */}
            <div
              className="qr-md-card-box-4" 
            >
              <div className="qr-md-flex-between-6">
                <div className="qr-md-flex-row-2" style={{ color: isExpired ? '#dc2626' : 'var(--primary-teal-dark)' }}>
                  <Clock size={16} />
                  <span>{isExpired ? 'Lịch hẹn đã bị hủy · Mã QR hết hiệu lực' : 'Tự động hủy lịch nếu chưa thanh toán sau:'}</span>
                </div>
                <div
                  className="qr-md-text-8" style={{ color: isExpired ? '#dc2626' : remainingSeconds <= 60 ? '#ea580c' : 'var(--primary-teal-dark)' }}
                >
                  {isExpired ? '00:00 (Đã hủy)' : formatTime(remainingSeconds)}
                </div>
              </div>

              {/* Progress Bar */}
              <div className="qr-md-card-box-5">
                <div
                  className="qr-md-block-4" style={{ width: `${progressPercent}%`, background: isExpired ? '#dc2626' : remainingSeconds <= 60 ? '#ea580c' : 'var(--primary-teal)' }}
                />
              </div>

              {!isExpired && (
                <div className="qr-md-text-9">
                  ⏳ Hệ thống đang tự động lắng nghe giao dịch chuyển khoản mỗi 2 giây...
                </div>
              )}
            </div>

            {/* KHUNG HIỂN THỊ MÃ QR */}
            <div
              className="qr-md-flex-between-7"
            >
              {isExpired ? (
                /* GIAO DIỆN KHI MÃ QR ĐÃ HẾT HẠN */
                <div className="qr-md-block-5">
                  <div
                    className="qr-md-flex-between-8"
                  >
                    <AlertTriangle size={32} />
                  </div>
                  <h4 className="qr-md-text-10">
                    Lịch hẹn đã bị hủy
                  </h4>
                  <p className="qr-md-text-11">
                    {appointment.cancel_reason || 'Quá 10 phút chưa thanh toán nên hệ thống đã tự động hủy lịch và giải phóng chỗ trong khung giờ.'}
                    {' '}Mã QR này <strong>không còn hiệu lực</strong>, vui lòng <strong>không chuyển khoản</strong>. Hãy đặt lịch mới nếu bạn vẫn muốn khám.
                  </p>
                  <button
                    onClick={onClose}
                    className="btn-primary-gradient qr-md-flex-row-3"
                  >
                    <ArrowRight size={16} />
                    <span>Đóng và đặt lịch mới</span>
                  </button>
                </div>
              ) : (
                /* HIỂN THỊ ẢNH VIETQR CHUẨN */
                <div className="qr-md-block-6">
                  <div
                    className="qr-md-card-box-6"
                  >
                    <img
                      src={qrUrl}
                      alt="VietQR PawDerm"
                      className="qr-md-size-box-1"
                      onError={(e) => {
                        e.target.src = `https://api.qrserver.com/v1/create-qr-code/?size=240x240&data=${encodeURIComponent(
                          `2|99|${bankInfo.account_no}|${bankInfo.account_name}||0|0|${qrAmount}|${memo}`
                        )}`;
                      }}
                    />
                  </div>
                  <div className="qr-md-flex-between-9">
                    <ShieldCheck size={14} className="qr-md-text-12" />
                    <span>Hỗ trợ chuyển nhanh 24/7 qua Napas247 từ mọi ngân hàng</span>
                  </div>
                </div>
              )}
            </div>

            {/* THÔNG TIN CHUYỂN KHOẢN CHI TIẾT CÓ NÚT COPY */}
            <div
              className="qr-md-flex-row-4"
            >
              {/* Ngân hàng */}
              <div className="qr-md-flex-between-10">
                <span className="qr-md-text-3">Ngân hàng thụ hưởng:</span>
                <strong className="qr-md-text-13">{bankInfo.bank_id} ({bankInfo.bank_id === 'OCB' ? 'Ngân hàng Phương Đông' : 'Ngân hàng Quân đội MB'})</strong>
              </div>

              {/* Tên chủ tài khoản */}
              <div className="qr-md-flex-between-10">
                <span className="qr-md-text-3">Chủ tài khoản:</span>
                <strong className="qr-md-text-13">{bankInfo.account_name}</strong>
              </div>

              {/* Số tài khoản */}
              <div className="qr-md-flex-between-10">
                <span className="qr-md-text-3">Số tài khoản:</span>
                <div className="qr-md-flex-row-5">
                  <strong className="qr-md-text-14">{bankInfo.account_no}</strong>
                  <button
                    onClick={() => copyToClipboard(bankInfo.account_no, 'account_no')}
                    className={`qr-md-flex-row-6 ${copiedField === 'account_no' ? 'is-copied' : ''}`}
                  >
                    {copiedField === 'account_no' ? <Check size={12} /> : <Copy size={12} />}
                    <span>{copiedField === 'account_no' ? 'Đã chép' : 'Sao chép'}</span>
                  </button>
                </div>
              </div>

              {/* Số tiền */}
              <div className="qr-md-flex-between-10">
                <span className="qr-md-text-3">Số tiền:</span>
                <div className="qr-md-flex-row-5">
                  <strong className="qr-md-text-15">
                    {qrAmount.toLocaleString('vi-VN')} VNĐ
                    {isTestPayment && (
                      <span className="qr-md-test-badge" title={`Giá gói thật: ${amount.toLocaleString('vi-VN')} VNĐ`}>
                        TEST · gói {amount.toLocaleString('vi-VN')}đ
                      </span>
                    )}
                  </strong>
                  <button
                    onClick={() => copyToClipboard(qrAmount.toString(), 'amount')}
                    className={`qr-md-flex-row-6 ${copiedField === 'amount' ? 'is-copied' : ''}`}
                  >
                    {copiedField === 'amount' ? <Check size={12} /> : <Copy size={12} />}
                    <span>{copiedField === 'amount' ? 'Đã chép' : 'Sao chép'}</span>
                  </button>
                </div>
              </div>

              {/* Nội dung chuyển khoản */}
              <div className="qr-md-flex-between-11">
                <span className="qr-md-text-3">Nội dung chuyển khoản (bắt buộc):</span>
                <div className="qr-md-flex-row-5">
                  <strong className="qr-md-card-box-7">
                    {memo}
                  </strong>
                  <button
                    onClick={() => copyToClipboard(memo, 'memo')}
                    className={`qr-md-flex-row-6 ${copiedField === 'memo' ? 'is-copied' : ''}`}
                  >
                    {copiedField === 'memo' ? <Check size={12} /> : <Copy size={12} />}
                    <span>{copiedField === 'memo' ? 'Đã chép' : 'Sao chép'}</span>
                  </button>
                </div>
              </div>
            </div>

            {/* NÚT DEMO TEST DÀNH CHO THUYẾT MINH BẢO VỆ ĐỒ ÁN */}
            <div
              className="qr-md-card-box-8"
            >
            </div>

            {/* NÚT ĐÓNG */}
            <div className="qr-md-flex-row-9">
              <button
                type="button"
                onClick={onClose}
                className="btn-filter-pill qr-md-text-17"
              >
                Đóng và thanh toán sau
              </button>

              {!isExpired && (
                <button
                  type="button"
                  onClick={handleCancelAppointment}
                  disabled={loadingCancel}
                  className="btn-filter-pill qr-md-flex-row-10 qr-md-btn-cancel"
                  title="Hủy lịch hẹn này (mã QR sẽ hết hiệu lực)"
                >
                  <X size={14} />
                  <span>{loadingCancel ? 'Đang hủy...' : 'Hủy lịch hẹn'}</span>
                </button>
              )}
            </div>
          </div>
        )}
      </div>
    </div>
  );
}
