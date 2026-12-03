import React, { useState, useEffect, useRef } from 'react';
import {
  QrCode, Clock, CheckCircle2, AlertTriangle, Copy, Check, RefreshCw,
  Zap, X, ShieldCheck, Sparkles, ArrowRight, Building, Smartphone
} from 'lucide-react';
import { appointmentService } from '../../services/appointmentService';
import '../../styles/appointmentPortal.css';

export default function PaymentQrModal({
  isOpen,
  appointment,
  onClose,
  onPaymentSuccess
}) {
  if (!isOpen || !appointment) return null;

  const [remainingSeconds, setRemainingSeconds] = useState(600);
  const [isExpired, setIsExpired] = useState(false);
  const [isPaid, setIsPaid] = useState(appointment.payment_status === 'paid');
  const [copiedField, setCopiedField] = useState(null);
  const [loadingRegenerate, setLoadingRegenerate] = useState(false);
  const [loadingSimulate, setLoadingSimulate] = useState(false);
  const [qrUrl, setQrUrl] = useState(appointment.payment_qr_url || '');

  const pollingRef = useRef(null);
  const timerRef = useRef(null);

  const amount = appointment.payment_amount || 200000;
  const memo = appointment.payment_memo || `PAWDERM ${appointment.id}`;
  const bankInfo = appointment.bank_info || {
    bank_id: 'OCB',
    account_no: '0795477302',
    account_name: 'BENH VIEN THU Y PAWDERM'
  };
  const fallbackQrUrl = `https://img.vietqr.io/image/${bankInfo.bank_id}-${bankInfo.account_no}-compact2.png?amount=${amount}&addInfo=${encodeURIComponent(memo)}&accountName=${encodeURIComponent(bankInfo.account_name)}`;

  // 1. Tính toán thời gian còn lại ban đầu (xử lý chuẩn múi giờ UTC từ Railway vs UTC+7 Việt Nam)
  useEffect(() => {
    setQrUrl(appointment.payment_qr_url || fallbackQrUrl);
    if (appointment.payment_status === 'paid') {
      setIsPaid(true);
      setIsExpired(false);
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
        } else if (res?.is_expired) {
          setIsExpired(true);
          if (pollingRef.current) clearInterval(pollingRef.current);
          if (timerRef.current) clearInterval(timerRef.current);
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

  // Xử lý tạo lại mã QR và gia hạn thêm 10 phút
  const handleRegenerateQr = async () => {
    setLoadingRegenerate(true);
    try {
      const res = await appointmentService.regeneratePaymentQr(appointment.id);
      if (res?.appointment) {
        setQrUrl(res.appointment.payment_qr_url);
        setIsExpired(false);
        setIsPaid(false);
        setRemainingSeconds(600);

        // Khởi động lại timer
        if (timerRef.current) clearInterval(timerRef.current);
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
      }
    } catch (err) {
      alert('Lỗi tạo lại mã QR: ' + err.message);
    } finally {
      setLoadingRegenerate(false);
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
                <strong>{appointment.appointment_time} · {appointment.appointment_date}</strong>
              </div>
              <div className="qr-md-flex-between-5">
                <span className="qr-md-text-3">Số tiền đã thanh toán:</span>
                <strong className="qr-md-text-5">{amount.toLocaleString('vi-VN')} VNĐ</strong>
              </div>
            </div>

            <button
              onClick={onClose}
              className="btn-primary-gradient qr-md-btn-box-1"
            >
              Hoàn tất & xem lịch hẹn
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
                  <span>{isExpired ? 'Mã QR đã hết thời gian (quá 10 phút)' : 'Thời gian hiệu lực của mã QR:'}</span>
                </div>
                <div
                  className="qr-md-text-8" style={{ color: isExpired ? '#dc2626' : remainingSeconds <= 60 ? '#ea580c' : 'var(--primary-teal-dark)' }}
                >
                  {isExpired ? '00:00 (Hết hạn)' : formatTime(remainingSeconds)}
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
                    Mã thanh toán đã hết hạn (10 phút)
                  </h4>
                  <p className="qr-md-text-11">
                    Để đảm bảo an toàn giao dịch và giữ chỗ cho khung giờ khám, mã QR này đã hết hiệu lực. Bạn có thể bấm nút bên dưới để tạo ngay mã QR mới gia hạn thêm 10 phút.
                  </p>
                  <button
                    onClick={handleRegenerateQr}
                    disabled={loadingRegenerate}
                    className="btn-primary-gradient qr-md-flex-row-3"
                  >
                    <RefreshCw size={16} className={loadingRegenerate ? 'spin' : ''} />
                    <span>{loadingRegenerate ? 'Đang tạo mã QR mới...' : '🔄 Tạo lại mã QR mới (Gia hạn 10 phút)'}</span>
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
                          `2|99|${bankInfo.account_no}|${bankInfo.account_name}||0|0|${amount}|${memo}`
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
                <strong className="qr-md-text-13">{bankInfo.bank_id} (Ngân hàng Quân đội MB)</strong>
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
                  <strong className="qr-md-text-15">{amount.toLocaleString('vi-VN')} VNĐ</strong>
                  <button
                    onClick={() => copyToClipboard(amount.toString(), 'amount')}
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
              <div className="qr-md-flex-between-12">
                <div>
                  <div className="qr-md-flex-row-7">
                    <Zap size={15} />
                    <span>Tính năng Thuyết minh Đồ án:</span>
                  </div>
                  <div className="qr-md-text-16">
                    Mô phỏng ngân hàng gửi webhook xác nhận tiền về ngay lập tức
                  </div>
                </div>

                <button
                  type="button"
                  onClick={handleSimulatePayment}
                  disabled={loadingSimulate || isPaid}
                  className="qr-md-flex-row-8"
                >
                  <Zap size={14} className={loadingSimulate ? 'spin' : ''} />
                  <span>{loadingSimulate ? 'Đang kích hoạt...' : '⚡ Kích hoạt thanh toán ngay (Demo Test)'}</span>
                </button>
              </div>
            </div>

            {/* NÚT ĐÓNG */}
            <div className="qr-md-flex-row-9">
              <button
                type="button"
                onClick={onClose}
                className="btn-filter-pill qr-md-text-17"
              >
                Đóng & Thanh toán sau
              </button>

              {!isExpired && (
                <button
                  type="button"
                  onClick={handleRegenerateQr}
                  disabled={loadingRegenerate}
                  className="btn-filter-pill qr-md-flex-row-10"
                 
                  title="Tạo lại mã nếu cần đổi nội dung"
                >
                  <RefreshCw size={14} className={loadingRegenerate ? 'spin' : ''} />
                  <span>Làm mới QR</span>
                </button>
              )}
            </div>
          </div>
        )}
      </div>
    </div>
  );
}
