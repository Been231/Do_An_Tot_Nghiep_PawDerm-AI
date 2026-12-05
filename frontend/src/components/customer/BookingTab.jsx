import React, { useState, useEffect, useMemo } from 'react';
import {
  Calendar, Clock, MapPin, Phone, Stethoscope, Sparkles, CheckCircle2,
  AlertCircle, ChevronRight, Heart, ShieldCheck, Plus, CalendarCheck,
  CreditCard, QrCode, RefreshCw, Zap, History, Lock, ArrowRight
} from 'lucide-react';
import { appointmentService } from '../../services/appointmentService';
import { authService } from '../../services/authService';
import PaymentQrModal from './PaymentQrModal';
import '../../styles/appointmentPortal.css';
import { formatDateVN } from '../../utils/formatDate';

// 4 mốc khung giờ khám bệnh viện chuẩn kèm số phút bắt đầu & kết thúc trong ngày
const TIME_SLOTS = [
  '08:00 - 09:30',
  '09:30 - 11:00',
  '14:00 - 15:30',
  '15:30 - 17:00'
];

const SLOT_META = {
  '08:00 - 09:30': { label: 'Ca sáng 1 (8h00 - 9h30)', startMins: 8 * 60, endMins: 9 * 60 + 30 },
  '09:30 - 11:00': { label: 'Ca sáng 2 (9h30 - 11h00)', startMins: 9 * 60 + 30, endMins: 11 * 60 },
  '14:00 - 15:30': { label: 'Ca chiều 1 (14h00 - 15h30)', startMins: 14 * 60, endMins: 15 * 60 + 30 },
  '15:30 - 17:00': { label: 'Ca chiều 2 (15h30 - 17h00)', startMins: 15 * 60 + 30, endMins: 17 * 60 }
};

const MAX_SLOT_CAPACITY = 12;

// Địa chỉ và thông tin Bệnh viện thú y PawDerm
const HOSPITAL_INFO = {
  address: '1A Lê Thị Xuyến, quận Thanh Khuê, Đà Nẵng',
  phone: '0795477302',
  hours: '8h-17h (Tất cả các ngày trong tuần)'
};


// Gói khám tại viện (tên phải trùng SERVICE_PRICING ở backend/app/services/appointment_service.py)
export const SERVICE_GENERAL = 'Khám da liễu tổng quát (đối chiếu kết quả AI)';
export const SERVICE_DEEP = 'Khám chuyên sâu và soi tươi tìm nấm, ghẻ';
export const SERVICE_ACUTE = 'Khám và xử lý viêm da cấp, dị ứng';
export const SERVICE_FOLLOW_UP = 'Tái khám theo hẹn của bác sĩ';
const BOOKING_SERVICES = [
  { title: SERVICE_GENERAL, price: '200.000đ', amount: 200000, when: 'Khám lần đầu hoặc đã quét ảnh AI.', desc: 'Bác sĩ khám trực tiếp, đối chiếu kết quả AI, chẩn đoán và kê đơn.' },
  { title: SERVICE_DEEP, price: '350.000đ', amount: 350000, when: 'Rụng lông thành mảng, nghi nấm hoặc ghẻ.', desc: 'Khám kèm soi tươi dưới kính hiển vi tìm nấm sợi, ký sinh trùng ghẻ.' },
  { title: SERVICE_ACUTE, price: '300.000đ', amount: 300000, when: 'Da lở loét, chảy dịch, ngứa dữ dội.', desc: 'Khám và xử lý tại chỗ: sát khuẩn vùng da tổn thương, giảm ngứa, ngăn bội nhiễm.' },
  { title: SERVICE_FOLLOW_UP, price: '150.000đ', amount: 150000, when: 'Chỉ chọn khi bác sĩ đã hẹn tái khám.', desc: 'Kiểm tra mức độ lành da và điều chỉnh phác đồ điều trị.' }
];

export default function AppointmentBookingTab({
  currentUser,
  pets = [],
  initialBookingData = null,
  recentDiagnosis = null,
  historyRecords = [],
  onOpenAddPetModal,
  onRequireAuth,
  onGoToHistory
}) {
  const [appointments, setAppointments] = useState([]);
  const [submitting, setSubmitting] = useState(false);
  const [simulatingQr, setSimulatingQr] = useState(false);
  const [feedbackMsg, setFeedbackMsg] = useState({ type: '', text: '' });
  const [activePaymentAppointment, setActivePaymentAppointment] = useState(null);
  const [showPaymentModal, setShowPaymentModal] = useState(false);

  // Đồng hồ thời gian thực để tự động khóa khung giờ đã qua & tự động nhảy sang ca kế tiếp
  const [nowTick, setNowTick] = useState(() => new Date());

  useEffect(() => {
    const timer = setInterval(() => {
      setNowTick(new Date());
    }, 15000);
    return () => clearInterval(timer);
  }, []);

  const formatDateYMD = (d) => {
    const year = d.getFullYear();
    const month = String(d.getMonth() + 1).padStart(2, '0');
    const day = String(d.getDate()).padStart(2, '0');
    return `${year}-${month}-${day}`;
  };

  const todayStr = useMemo(() => formatDateYMD(nowTick), [nowTick]);

  // Đồng hồ đếm ngược 10 phút tự hủy lịch chưa thanh toán (thẻ phiếu STT bên phải)
  const [qrNowMs, setQrNowMs] = useState(() => Date.now());
  const [cancellingActive, setCancellingActive] = useState(false);
  const activeIsPending =
    activePaymentAppointment?.payment_status === 'pending_payment' &&
    activePaymentAppointment?.status !== 'cancelled';

  useEffect(() => {
    if (!activeIsPending) return;
    setQrNowMs(Date.now());
    const t = setInterval(() => setQrNowMs(Date.now()), 1000);
    return () => clearInterval(t);
  }, [activePaymentAppointment?.id, activeIsPending]);

  const qrDeadlineMs = activePaymentAppointment?.payment_qr_expires_at
    ? new Date(activePaymentAppointment.payment_qr_expires_at).getTime()
    : NaN;
  const qrRemainingSec = Number.isFinite(qrDeadlineMs)
    ? Math.max(0, Math.floor((qrDeadlineMs - qrNowMs) / 1000))
    : null;
  const activeIsCancelled =
    !!activePaymentAppointment &&
    activePaymentAppointment.payment_status !== 'paid' &&
    (activePaymentAppointment.status === 'cancelled' ||
      activePaymentAppointment.payment_status === 'expired' ||
      qrRemainingSec === 0);

  const formatMMSS = (sec) =>
    `${String(Math.floor(sec / 60)).padStart(2, '0')}:${String(sec % 60).padStart(2, '0')}`;
  const tomorrowStr = useMemo(() => {
    const t = new Date(nowTick);
    t.setDate(t.getDate() + 1);
    return formatDateYMD(t);
  }, [nowTick]);

  const currentTimeStr = useMemo(() => {
    return `${String(nowTick.getHours()).padStart(2, '0')}:${String(nowTick.getMinutes()).padStart(2, '0')}`;
  }, [nowTick]);

  // Kiểm tra 1 khung giờ đã qua giờ hay chưa (nếu đặt trong ngày hôm nay)
  const isSlotPast = (slot, targetDateStr, nowObj = nowTick) => {
    if (!targetDateStr) return false;
    const today = formatDateYMD(nowObj);
    if (targetDateStr < today) return true;
    if (targetDateStr > today) return false;
    const meta = SLOT_META[slot];
    if (!meta) return false;
    const currentMins = nowObj.getHours() * 60 + nowObj.getMinutes();
    // Ví dụ: 09:30 hoặc 10:30 -> currentMins >= 570 -> Khung '08:00 - 09:30' đã qua giờ, tự nhảy sang '09:30 - 11:00'
    return currentMins >= meta.endMins;
  };

  // Tìm khung giờ hợp lệ đầu tiên theo ngày & giờ hiện tại
  const getRecommendedSlot = (targetDateStr, slotsMap = {}, nowObj = nowTick) => {
    for (const slot of TIME_SLOTS) {
      const info = slotsMap[slot];
      const past = isSlotPast(slot, targetDateStr, nowObj) || Boolean(info?.is_past);
      const full = info?.is_full ?? false;
      if (!past && !full) {
        return slot;
      }
    }
    return '';
  };

  // Form State
  const [selectedPetId, setSelectedPetId] = useState(pets.length > 0 ? pets[0].id : 'custom');
  const [customPetName, setCustomPetName] = useState('');
  const [customPetSpecies, setCustomPetSpecies] = useState('Chó 🐶');
  const [phone, setPhone] = useState(currentUser?.phone || '');
  const [appointmentDate, setAppointmentDate] = useState(() => formatDateYMD(new Date()));
  const [appointmentTime, setAppointmentTime] = useState(() => {
    const initialToday = formatDateYMD(new Date());
    return getRecommendedSlot(initialToday, {}, new Date()) || TIME_SLOTS[0];
  });
  const [serviceTitle, setServiceTitle] = useState(SERVICE_GENERAL);
  // Khách đã tự chọn gói thì không tự đổi gói theo kết quả AI nữa
  const [serviceTouched, setServiceTouched] = useState(false);
  const [doctorName, setDoctorName] = useState('BS. CKII Nguyễn Thị Mai Hương');
  const [notes, setNotes] = useState('');
  const [attachedAIDiagnosis, setAttachedAIDiagnosis] = useState(null);

  // Tình trạng 4 khung giờ trong ngày (đã đặt / còn trống / đã qua giờ)
  const [slotAvailability, setSlotAvailability] = useState({});
  const [loadingSlots, setLoadingSlots] = useState(false);
  const [activeDoctors, setActiveDoctors] = useState([
    {
      id: '450f4a18-97c6-401b-968e-bc76fe460e1e',
      full_name: 'BS. CKII Nguyễn Thị Mai Hương',
      specialty: 'Chuyên khoa Da liễu và Ký sinh trùng thú y'
    }
  ]);

  useEffect(() => {
    authService.getActiveDoctors().then((docs) => {
      if (docs && docs.length > 0) {
        setActiveDoctors(docs);
        setDoctorName(docs[0].full_name);
      }
    }).catch(() => {});
  }, []);

  const SERVICES = BOOKING_SERVICES;
  const selectedService = SERVICES.find(s => s.title === serviceTitle);

  // Kết quả AI đính kèm là nấm / ghẻ -> gợi ý gói có soi tươi (trừ khi khách đã tự chọn hoặc đang đặt tái khám)
  useEffect(() => {
    if (serviceTouched || !attachedAIDiagnosis || serviceTitle === SERVICE_FOLLOW_UP) return;
    const name = String(attachedAIDiagnosis.ai_disease_name || '').toLowerCase();
    if (name.includes('nấm') || name.includes('ghẻ')) setServiceTitle(SERVICE_DEEP);
  }, [attachedAIDiagnosis]);

  // Tự động đính kèm kết quả AI bệnh lý gần nhất nếu có
  useEffect(() => {
    const diseasedRecord = historyRecords && historyRecords.length > 0
      ? historyRecords.find(r => r.disease_key !== 'healthy' && !String(r.disease_name_vi || '').toLowerCase().includes('khỏe mạnh')) || historyRecords[0]
      : null;
    const sourceDiag = recentDiagnosis || diseasedRecord;
    if (sourceDiag && !attachedAIDiagnosis) {
      setAttachedAIDiagnosis({
        ai_diagnosis_id: sourceDiag.id || '',
        ai_disease_name: sourceDiag.disease_name_vi || sourceDiag.disease_name || '',
        ai_confidence: sourceDiag.confidence || 0,
        ai_image_url: sourceDiag.image_url || '',
        ai_probabilities: sourceDiag.probabilities || [],
        ai_severity: sourceDiag.severity_level || sourceDiag.severity || 'Trung bình'
      });
    }
  }, [recentDiagnosis, historyRecords]);

  // 1. Tải danh sách lịch hẹn của khách hàng & tự động điền SĐT từ hồ sơ tài khoản (vẫn cho phép sửa tự do)
  useEffect(() => {
    if (currentUser?.phone) {
      setPhone((prev) => (prev ? prev : currentUser.phone));
    } else if (currentUser?.id && authService.getProfile) {
      authService.getProfile().then((prof) => {
        if (prof?.phone) setPhone((prev) => (prev ? prev : prof.phone));
      }).catch(() => {});
    }
    loadAppointments();
  }, [currentUser]);

  // Nếu hồ sơ chưa có SĐT nhưng khách từng đặt lịch trước đó, tự điền SĐT gần nhất để đỡ gõ lại
  useEffect(() => {
    if (!phone && appointments.length > 0 && appointments[0]?.phone) {
      setPhone(appointments[0].phone);
    }
  }, [appointments]);

  // 2. Tải số lượng người đặt của 4 khung giờ theo ngày đã chọn
  useEffect(() => {
    if (appointmentDate) {
      loadSlotAvailability(appointmentDate);
    }
  }, [appointmentDate]);

  // 3. Tự động nhảy khung giờ (Auto-Jump) khi khung đang chọn bị quá giờ hoặc đầy chỗ
  useEffect(() => {
    if (!appointmentDate) return;
    const curInfo = slotAvailability[appointmentTime];
    const curPast = isSlotPast(appointmentTime, appointmentDate, nowTick) || Boolean(curInfo?.is_past);
    const curFull = curInfo?.is_full ?? false;

    if (!appointmentTime || curPast || curFull) {
      const nextValid = getRecommendedSlot(appointmentDate, slotAvailability, nowTick);
      if (nextValid && nextValid !== appointmentTime) {
        setAppointmentTime(nextValid);
      }
    }
  }, [appointmentDate, slotAvailability, nowTick]);

  // 4. Đồng bộ thú cưng khi danh sách pets thay đổi
  useEffect(() => {
    if (pets.length > 0 && selectedPetId === 'custom' && !customPetName) {
      setSelectedPetId(pets[0].id);
    }
  }, [pets]);

  // 5. Khởi tạo dữ liệu khi được chuyển tiếp từ màn hình Chẩn đoán AI
  useEffect(() => {
    if (initialBookingData) {
      if (initialBookingData.pet?.id) {
        setSelectedPetId(initialBookingData.pet.id);
      } else if (initialBookingData.pet?.name) {
        setCustomPetName(initialBookingData.pet.name);
        if (initialBookingData.pet.species) setCustomPetSpecies(initialBookingData.pet.species);
        setSelectedPetId('custom');
      }
      if (initialBookingData.notes) {
        setNotes(initialBookingData.notes);
      }
      // Gói khám: mặc định "Khám tổng quát"; đặt lịch tái khám thì chọn gói "Tái khám"
      setServiceTitle(initialBookingData.service_title || SERVICE_GENERAL);
      // Ngày hẹn tái khám do bác sĩ chỉ định (bỏ qua nếu đã qua ngày)
      if (initialBookingData.appointment_date && initialBookingData.appointment_date >= formatDateYMD(new Date())) {
        setAppointmentDate(initialBookingData.appointment_date);
      }
      if (initialBookingData.ai_disease_name || initialBookingData.diseaseName) {
        setAttachedAIDiagnosis({
          ai_diagnosis_id: initialBookingData.ai_diagnosis_id || '',
          ai_disease_name: initialBookingData.ai_disease_name || initialBookingData.diseaseName || '',
          ai_confidence: initialBookingData.ai_confidence || 0,
          ai_image_url: initialBookingData.ai_image_url || '',
          ai_probabilities: initialBookingData.ai_probabilities || [],
          ai_severity: initialBookingData.ai_severity || ''
        });
      }
    }
  }, [initialBookingData]);

  const loadAppointments = async () => {
    if (!currentUser?.id) {
      setAppointments([]);
      return;
    }
    try {
      const data = await appointmentService.getMyAppointments(currentUser.id);
      const list = data || [];
      setAppointments(list);
      // Dùng functional update để luôn lấy lịch hẹn đang hiển thị MỚI NHẤT
      // (tránh stale closure ghi đè lịch vừa đặt bằng lịch cũ, gây QR sai số tiền)
      setActivePaymentAppointment(prev => {
        if (prev?.id) {
          const updated = list.find(a => a.id === prev.id);
          // Giữ lại link QR / hạn QR nếu bản ghi đọc lại thiếu các trường này
          return updated ? { ...prev, ...updated, payment_qr_url: updated.payment_qr_url || prev.payment_qr_url } : prev;
        }
        // Nếu có lịch vừa đặt đang chờ thanh toán QR, hiển thị sẵn ở cột phải
        const pendingQr = list.find(a => a.status !== 'cancelled' && a.payment_status === 'pending_payment');
        return pendingQr || prev;
      });
    } catch (e) {
      console.warn('Lỗi tải danh sách lịch hẹn:', e);
    }
  };

  const loadSlotAvailability = async (dateStr) => {
    setLoadingSlots(true);
    try {
      const res = await appointmentService.getSlotAvailability(dateStr);
      if (res?.slots) {
        setSlotAvailability(res.slots);
        const nextValid = getRecommendedSlot(dateStr, res.slots, new Date());
        const currentInfo = res.slots[appointmentTime];
        const currentInvalid = !appointmentTime || currentInfo?.is_full || currentInfo?.is_past || isSlotPast(appointmentTime, dateStr, new Date());
        if (currentInvalid && nextValid) {
          setAppointmentTime(nextValid);
        }
      }
    } catch (e) {
      console.warn('Lỗi kiểm tra khung giờ:', e);
    } finally {
      setLoadingSlots(false);
    }
  };

  // Kiểm tra xem tất cả 4 ca của ngày đang chọn đã qua giờ hết chưa
  const allSlotsPastToday = useMemo(() => {
    if (appointmentDate !== todayStr) return false;
    return TIME_SLOTS.every(slot => {
      const info = slotAvailability[slot];
      return isSlotPast(slot, appointmentDate, nowTick) || Boolean(info?.is_past);
    });
  }, [appointmentDate, todayStr, slotAvailability, nowTick]);

  const handleBookingSubmit = async (e) => {
    e.preventDefault();
    setFeedbackMsg({ type: '', text: '' });

    if (!currentUser) {
      onRequireAuth?.('login');
      return;
    }

    if (!appointmentDate || appointmentDate < todayStr) {
      setFeedbackMsg({
        type: 'error',
        text: `⚠️ Ngày hẹn khám không thể là ngày trong quá khứ! Vui lòng chọn từ ngày hôm nay (${formatDateVN(todayStr)}) trở đi.`
      });
      return;
    }

    // Kiểm tra khung giờ đã qua giờ hay chưa
    const slotInfo = slotAvailability[appointmentTime];
    const slotPast = isSlotPast(appointmentTime, appointmentDate, new Date()) || Boolean(slotInfo?.is_past);
    if (slotPast) {
      const nextSlot = getRecommendedSlot(appointmentDate, slotAvailability, new Date());
      if (nextSlot) {
        setAppointmentTime(nextSlot);
        setFeedbackMsg({
          type: 'error',
          text: `⏰ Khung giờ "${appointmentTime}" đã qua giờ nhận lịch! Hệ thống đã tự động chuyển sang khung giờ "${nextSlot}". Vui lòng kiểm tra và bấm xác nhận lại.`
        });
      } else {
        setFeedbackMsg({
          type: 'error',
          text: `⏰ Tất cả các khung giờ khám hôm nay (${todayStr}) đã qua giờ! Vui lòng chuyển sang đặt lịch cho ngày mai (${tomorrowStr}).`
        });
      }
      return;
    }

    if (slotInfo && slotInfo.is_full) {
      setFeedbackMsg({
        type: 'error',
        text: `Khung giờ "${appointmentTime}" ngày ${appointmentDate} đã đủ 12 lượt đặt khám. Vui lòng chọn khung giờ khác!`
      });
      return;
    }

    let petName = '';
    let petSpecies = 'Chó / Mèo';

    if (selectedPetId && selectedPetId !== 'custom') {
      const p = pets.find(item => item.id === selectedPetId);
      if (p) {
        petName = p.name;
        petSpecies = p.species || 'Chó / Mèo';
      }
    } else {
      petName = customPetName.trim();
      petSpecies = customPetSpecies;
    }

    if (!petName) {
      setFeedbackMsg({ type: 'error', text: 'Vui lòng nhập tên bé cưng của bạn cần đưa đi khám!' });
      return;
    }

    const cleanedPhone = phone.trim().replace(/[\s.-]/g, '');
    if (!cleanedPhone || !/^(0[35789][0-9]{8}|(\+84)[35789][0-9]{8})$/.test(cleanedPhone)) {
      setFeedbackMsg({
        type: 'error',
        text: '⚠️ Số điện thoại không hợp lệ! Vui lòng nhập đúng 10 chữ số chuẩn di động Việt Nam (đầu 03, 05, 07, 08, 09).'
      });
      return;
    }

    setSubmitting(true);
    try {
      const selectedSvc = SERVICES.find(s => s.title === serviceTitle);
      const payload = {
        user_id: currentUser?.id,
        owner_name: currentUser?.full_name || currentUser?.username || 'Khách hàng',
        phone: cleanedPhone,
        pet_id: selectedPetId !== 'custom' ? selectedPetId : '',
        pet_name: petName,
        pet_species: petSpecies,
        service_title: serviceTitle,
        payment_amount: selectedSvc?.amount || 200000,
        appointment_date: appointmentDate,
        appointment_time: appointmentTime,
        doctor_name: doctorName,
        notes: notes.trim(),
        ai_diagnosis_id: attachedAIDiagnosis?.ai_diagnosis_id || '',
        ai_disease_name: attachedAIDiagnosis?.ai_disease_name || '',
        ai_confidence: attachedAIDiagnosis?.ai_confidence || 0,
        ai_image_url: attachedAIDiagnosis?.ai_image_url || '',
        ai_probabilities: attachedAIDiagnosis?.ai_probabilities || [],
        ai_severity: attachedAIDiagnosis?.ai_severity || ''
      };

      const res = await appointmentService.createAppointment(payload);
      if (res?.appointment) {
        setActivePaymentAppointment(res.appointment);
        setShowPaymentModal(true);
      }
      setFeedbackMsg({
        type: 'success',
        text: `🎉 Đã tạo phiếu khám thành công cho bé "${petName}" (${res?.appointment?.queue_code || 'STT'})! Vui lòng quét mã VietQR bên phải hoặc trên cửa sổ QR để hoàn tất giữ chỗ.`
      });

      setNotes('');
      if (selectedPetId === 'custom') {
        setCustomPetName('');
      }

      loadAppointments();
      loadSlotAvailability(appointmentDate);
    } catch (err) {
      setFeedbackMsg({ type: 'error', text: err.message || 'Lỗi khi gửi yêu cầu đặt lịch hẹn!' });
    } finally {
      setSubmitting(false);
    }
  };

  useEffect(() => {
    if (activeIsCancelled && activePaymentAppointment?.status !== 'cancelled') {
      loadAppointments();
      loadSlotAvailability(appointmentDate);
    }
  }, [activeIsCancelled]);

  // Khách tự hủy lịch đang chờ thanh toán ngay trên thẻ phiếu STT
  const handleCancelActiveAppointment = async () => {
    const apt = activePaymentAppointment;
    if (!apt?.id) return;
    if (!window.confirm(`Bạn có chắc muốn hủy lịch hẹn #${apt.id} cho bé "${apt.pet_name}"? Mã QR sẽ không còn hiệu lực.`)) {
      return;
    }
    setCancellingActive(true);
    try {
      await appointmentService.updateStatus(apt.id, 'cancelled');
      setShowPaymentModal(false);
      setFeedbackMsg({ type: 'success', text: `Đã hủy lịch hẹn #${apt.id}. Bạn có thể đặt lịch mới bất cứ lúc nào.` });
      await loadAppointments();
      loadSlotAvailability(appointmentDate);
    } catch (err) {
      alert('Không thể hủy lịch hẹn: ' + err.message);
    } finally {
      setCancellingActive(false);
    }
  };

  // Xử lý mô phỏng thanh toán nhanh ngay trên thẻ QR bên phải
  const handleQuickSimulatePayment = async (aptId) => {
    if (!aptId) return;
    setSimulatingQr(true);
    try {
      const res = await appointmentService.simulatePayment(aptId);
      if (res?.appointment) {
        setActivePaymentAppointment(res.appointment);
      }
      await loadAppointments();
      loadSlotAvailability(appointmentDate);
    } catch (err) {
      alert('Lỗi xác nhận thanh toán: ' + err.message);
    } finally {
      setSimulatingQr(false);
    }
  };

  return (
    <div className="appointment-portal-section">
      {/* 1. HERO BANNER: THÔNG TIN BỆNH VIỆN PAWDERM ĐÀ NẴNG */}
      <div
        className="card hospital-hero-banner mb-4 apt-bk-card-box-1"
      >
        <div className="flex-between flex-wrap gap-3">
          <div>
            <div className="apt-bk-flex-row-1">
              <span className="apt-bk-text-1">🏥</span>
              <h2 className="apt-bk-text-2">
                Bệnh viện thú y PawDerm — Trung tâm khám da liễu thú cưng
              </h2>
            </div>
            <p className="apt-bk-text-3">
              Đặt lịch khám trực tiếp để được <strong>Bác sĩ chuyên khoa khám lâm sàng, soi tươi vi nấm</strong> và nhận mã số thứ tự (STT) tự động qua cổng VietQR.
            </p>
          </div>

          <div
            className="hospital-info-pills apt-bk-flex-row-2"
          >
            <div className="apt-bk-flex-row-3">
              <MapPin size={16} className="apt-bk-text-4" />
              <span><strong>{HOSPITAL_INFO.address}</strong></span>
            </div>
            <div className="apt-bk-flex-row-4">
              <Phone size={16} className="apt-bk-block-1" />
              <span>Hotline liên hệ / Đặt hẹn: <strong>{HOSPITAL_INFO.phone}</strong></span>
            </div>
            <div className="apt-bk-flex-row-5">
              <Clock size={16} className="apt-bk-block-1" />
              <span>Giờ mở cửa: <strong>{HOSPITAL_INFO.hours}</strong></span>
            </div>
          </div>
        </div>
      </div>

      {/* 2. BỐ CỤC 2 CỘT: FORM ĐẶT LỊCH (TRÁI) & PHIẾU THANH TOÁN VIETQR TRỰC TIẾP (PHẢI) */}
      <div className="apt-bk-grid-1">

        {/* CỘT TRÁI: FORM ĐĂNG KÝ KHÁM BỆNH VIỆN */}
        <div className="card booking-form-card apt-bk-card-box-2">
          <div className="apt-bk-flex-between-1">
            <div className="apt-bk-flex-row-6">
              <CalendarCheck size={20} className="apt-bk-text-5" />
              <div>
                <h3 className="apt-bk-text-6">Phiếu đăng ký khám bệnh</h3>
                <span className="apt-bk-text-7">Hệ thống tự động khóa ca đã qua giờ và chọn ca khám gần nhất</span>
              </div>
            </div>

            {onGoToHistory && (
              <button
                type="button"
                onClick={() => onGoToHistory('appointments')}
                className="apt-bk-flex-row-7"
              >
                <History size={14} />
                <span>Lịch sử đặt khám ({appointments.length})</span>
              </button>
            )}
          </div>

          {feedbackMsg.text && (
            <div className={`auth-alert-message ${feedbackMsg.type} mb-3 apt-bk-flex-row-8 ${feedbackMsg.type === 'success' ? 'apt-alert-success' : 'apt-alert-error'}`}>
              {feedbackMsg.type === 'success' ? <CheckCircle2 size={16} /> : <AlertCircle size={16} />}
              <span>{feedbackMsg.text}</span>
            </div>
          )}

          <form onSubmit={handleBookingSubmit}>
            {/* THÔNG TIN BÉ CƯNG */}
            <div className="mb-3">
              <label className="apt-bk-text-8">
                Bé cưng cần khám *
              </label>

              {pets.length > 0 ? (
                <div>
                  <div className="apt-bk-flex-row-9">
                    <select
                      className="clean-input-pill apt-bk-card-box-3"
                      value={selectedPetId}
                      onChange={(e) => setSelectedPetId(e.target.value)}
                    >
                      {pets.map((p) => (
                        <option key={p.id} value={p.id}>
                          🐾 {p.name} ({p.species || 'Thú cưng'})
                        </option>
                      ))}
                      <option value="custom">+ Tự nhập tên bé cưng khác...</option>
                    </select>
                    <button
                      type="button"
                      className="btn-filter-pill apt-bk-block-2"
                      onClick={onOpenAddPetModal}
                      title="Thêm bé cưng mới vào hồ sơ"
                    >
                      <Plus size={16} />
                    </button>
                  </div>

                  {selectedPetId === 'custom' && (
                    <div className="apt-bk-grid-2">
                      <input
                        type="text"
                        className="clean-input-pill apt-bk-card-box-4"
                        placeholder="Nhập tên bé cưng..."
                        value={customPetName}
                        onChange={(e) => setCustomPetName(e.target.value)}
                       
                        required
                      />
                      <select
                        className="clean-input-pill apt-bk-card-box-5"
                        value={customPetSpecies}
                        onChange={(e) => setCustomPetSpecies(e.target.value)}
                      >
                        <option value="Chó 🐶">Chó 🐶</option>
                        <option value="Mèo 🐱">Mèo 🐱</option>
                        <option value="Thú cưng khác 🐾">Khác 🐾</option>
                      </select>
                    </div>
                  )}
                </div>
              ) : (
                <div className="apt-bk-grid-3">
                  <input
                    type="text"
                    className="clean-input-pill apt-bk-card-box-4"
                    placeholder="Nhập tên bé cưng (ví dụ: Mochi, LuLu...)"
                    value={customPetName}
                    onChange={(e) => setCustomPetName(e.target.value)}
                   
                    required
                  />
                  <select
                    className="clean-input-pill apt-bk-card-box-5"
                    value={customPetSpecies}
                    onChange={(e) => setCustomPetSpecies(e.target.value)}
                  >
                    <option value="Chó 🐶">Chó 🐶</option>
                    <option value="Mèo 🐱">Mèo 🐱</option>
                    <option value="Thú cưng khác 🐾">Khác 🐾</option>
                  </select>
                </div>
              )}
            </div>

            {/* SỐ ĐIỆN THOẠI & NGÀY KHÁM */}
            <div className="apt-bk-grid-4">
              <div>
                <label className="apt-bk-text-8">
                  Ngày hẹn khám (Từ hôm nay) *
                </label>
                <div className="vn-date-input-wrap">
                <input
                  type="date"
                  lang="vi"
                  min={todayStr}
                  className="clean-input-pill apt-bk-card-box-6 vn-date-input"
                  onClick={(e) => { try { e.currentTarget.showPicker?.(); } catch { /* trình duyệt cũ */ } }}
                  value={appointmentDate}
                  onChange={(e) => {
                    const val = e.target.value;
                    if (val && val < todayStr) {
                      setFeedbackMsg({
                        type: 'error',
                        text: `⚠️ Không thể chọn ngày trong quá khứ! Vui lòng chọn từ hôm nay (${formatDateVN(todayStr)}) trở đi.`
                      });
                      return;
                    }
                    setFeedbackMsg({ type: '', text: '' });
                    setAppointmentDate(val);
                  }}
                 
                  required
                />
                <span className="vn-date-display" aria-hidden="true">{formatDateVN(appointmentDate) || 'dd/mm/yyyy'}</span>
                </div>
              </div>

              <div>
                <label className="apt-bk-text-8">
                  Số điện thoại người đưa khám *
                </label>
                <input
                  type="tel"
                  className="clean-input-pill apt-bk-card-box-6"
                  placeholder="Nhập SĐT (10 số)..."
                  value={phone}
                  onChange={(e) => setPhone(e.target.value)}
                 
                  required
                />
              </div>
            </div>

            {/* DỊCH VỤ KHÁM & BÁC SĨ */}
            <div className="apt-bk-grid-5">
              <div>
                <label className="apt-bk-text-8">
                  Dịch vụ khám da liễu *
                </label>
                <select
                  className="clean-input-pill apt-bk-card-box-6"
                  value={serviceTitle}
                  onChange={(e) => { setServiceTitle(e.target.value); setServiceTouched(true); }}
                >
                  {SERVICES.map((s, idx) => (
                    <option key={idx} value={s.title}>
                      {s.title} ({s.price})
                    </option>
                  ))}
                </select>
                {selectedService && (
                  <div className="apt-bk-svc-hint">
                    <strong>Phù hợp khi:</strong> {selectedService.when}
                    <span>{selectedService.desc}</span>
                  </div>
                )}
              </div>

              <div>
                <label className="apt-bk-text-8">
                  Bác sĩ chuyên khoa phụ trách *
                </label>
                <select
                  className="clean-input-pill apt-bk-card-box-6"
                  value={doctorName}
                  onChange={(e) => setDoctorName(e.target.value)}
                >
                  {activeDoctors.map((doc) => (
                    <option key={doc.id || doc.username || doc.full_name} value={doc.full_name}>
                      🩺 {doc.full_name} ({doc.specialty || 'Chuyên khoa Da liễu'})
                    </option>
                  ))}
                  <option value="Hội đồng Bác sĩ Da Liễu PawDerm">🛡️ Hội đồng bác sĩ da liễu PawDerm</option>
                </select>
              </div>
            </div>

            {/* 4 MỐC KHUNG GIỜ KHÁM THÔNG MINH (KHÓA CA QUÁ GIỜ & TỰ ĐỘNG NHẢY CA KẾ TIẾP) */}
            <div className="mb-3">
              <div className="flex-between mb-2 flex-wrap gap-2">
                <label className="apt-bk-text-10">
                  Khung giờ khám bệnh viện *
                </label>
                {loadingSlots && (
                  <span className="apt-bk-flex-row-10 is-loading">
                    <Clock size={12} />
                    Đang đồng bộ chỗ trống...
                  </span>
                )}
              </div>

              <div className="apt-bk-grid-6">
                {TIME_SLOTS.map((slot) => {
                  const info = slotAvailability[slot];
                  const booked = info?.booked ?? 0;
                  const available = info?.available ?? MAX_SLOT_CAPACITY;
                  const isFull = info?.is_full ?? (booked >= MAX_SLOT_CAPACITY);
                  const isPast = isSlotPast(slot, appointmentDate, nowTick) || Boolean(info?.is_past);
                  const isDisabled = isFull || isPast;
                  const isSelected = appointmentTime === slot && !isDisabled;

                  return (
                    <button
                      key={slot}
                      type="button"
                      disabled={isDisabled}
                      onClick={() => {
                        if (!isDisabled) {
                          setAppointmentTime(slot);
                          setFeedbackMsg({ type: '', text: '' });
                        }
                      }}
                      title={
                        isPast
                          ? `Khung giờ ${slot} đã qua giờ thực tế (${currentTimeStr}) nên không thể chọn`
                          : isFull
                            ? `Khung giờ ${slot} đã kín 12/12 chỗ`
                            : `Chọn khung giờ khám ${slot}`
                      }
                      className={`apt-bk-card-box-7 ${isDisabled ? 'is-disabled' : ''} ${isPast ? 'is-past' : ''} ${isSelected ? 'is-selected' : ''}`}
                    >
                      <div className={`apt-bk-text-11 ${isPast ? 'is-past' : ''} ${isDisabled ? 'is-disabled' : isSelected ? 'is-selected' : ''}`}>
                        {slot}
                      </div>

                      <div className={`apt-bk-flex-between-2 ${isPast ? 'sub-past' : isFull ? 'sub-full' : isSelected ? 'sub-selected' : available <= 3 ? 'sub-low' : 'sub-ok'}`}>
                        {isPast ? (
                          <>
                            <Lock size={12} />
                            <span>Đã qua giờ</span>
                          </>
                        ) : isFull ? (
                          <span>🚫 Hết chỗ (12/12)</span>
                        ) : isSelected ? (
                          <span>✓ Đang chọn • Còn {available}/12 chỗ</span>
                        ) : (
                          <span>Còn {available}/12 chỗ</span>
                        )}
                      </div>
                    </button>
                  );
                })}
              </div>

              {/* BANNER KHI TẤT CẢ 4 KHUNG GIỜ HÔM NAY ĐÃ QUA GIỜ (> 17:00) */}
              {allSlotsPastToday && (
                <div
                  className="apt-bk-flex-between-3"
                >
                  <div className="apt-bk-text-12">
                    ⏰ Hiện tại là <strong>{currentTimeStr}</strong> — Tất cả 4 khung giờ khám ngày hôm nay đã kết thúc.
                  </div>
                  <button
                    type="button"
                    onClick={() => {
                      setAppointmentDate(tomorrowStr);
                      setAppointmentTime(TIME_SLOTS[0]);
                      setFeedbackMsg({ type: '', text: '' });
                    }}
                    className="apt-bk-flex-row-11"
                  >
                    <Calendar size={13} />
                    <span>Chuyển sang đặt Ngày mai ({tomorrowStr})</span>
                  </button>
                </div>
              )}
            </div>

            {/* HỒ SƠ CHẨN ĐOÁN AI ĐÍNH KÈM GỬI BÁC SĨ */}
            {attachedAIDiagnosis && attachedAIDiagnosis.ai_disease_name && (
              <div
                className="apt-bk-flex-row-12"
              >
                {attachedAIDiagnosis.ai_image_url && (
                  <img
                    src={attachedAIDiagnosis.ai_image_url}
                    alt="Ảnh bệnh tích AI đính kèm"
                    className="apt-bk-card-box-8"
                  />
                )}
                <div className="apt-bk-block-3">
                  <div className="apt-bk-flex-row-13">
                    <Sparkles size={13} />
                    <span>ĐÃ ĐÍNH KÈM HỒ SƠ QUÉT AI GỬI BÁC SĨ</span>
                  </div>
                  <div className="apt-bk-text-13">
                    {attachedAIDiagnosis.ai_disease_name}{' '}
                    <span className="apt-bk-text-14">
                      ({Math.round((attachedAIDiagnosis.ai_confidence <= 1 ? attachedAIDiagnosis.ai_confidence * 100 : attachedAIDiagnosis.ai_confidence) * 10) / 10}% tin cậy)
                    </span>
                  </div>
                </div>
              </div>
            )}

            {/* Ô NHẬP MÔ TẢ & GHI CHÚ */}
            <div className="mb-4">
              <label className="apt-bk-text-8">
                Mô tả triệu chứng và ghi chú gửi bác sĩ
              </label>
              <textarea
                rows={3}
                className="clean-input-pill apt-bk-card-box-9"
                placeholder="Mô tả thêm tình trạng bé cưng (vị trí tổn thương, thời gian phát hiện, biểu hiện lạ...)"
                value={notes}
                onChange={(e) => setNotes(e.target.value)}
               
              />
            </div>

            <button
              type="submit"
              id="btn-confirm-booking"
              className="btn-primary-gradient apt-bk-flex-between-4"
              disabled={submitting || allSlotsPastToday || (slotAvailability[appointmentTime]?.is_full)}

            >
              <QrCode size={18} />
              <span>{submitting ? 'Đang khởi tạo mã VietQR và số STT...' : 'Đặt lịch và nhận mã VietQR'}</span>
            </button>
          </form>
        </div>

        {/* CỘT PHẢI: KHUNG QUÉT MÃ VIETQR GIỮ CHỖ & PHIẾU SỐ THỨ TỰ (STT) */}
        <div className="qr-ticket-column">
          {activePaymentAppointment ? (
            <div
              className={`card animate-fadeIn apt-bk-card-box-10 ${activePaymentAppointment.payment_status === 'paid' ? 'is-paid' : 'is-unpaid'}`}
            >
              {/* HEADER PHIẾU QR */}
              <div className="flex-between mb-3 flex-wrap gap-2 apt-bk-block-4">
                <div className="apt-bk-flex-row-14">
                  <QrCode size={20} className="apt-bk-text-5" />
                  <div>
                    <h3 className="apt-bk-text-15">
                      Phiếu số thứ tự và thanh toán VietQR
                    </h3>
                    <span className="apt-bk-text-7">
                      Mã lịch hẹn: <strong>#{activePaymentAppointment.id}</strong>
                    </span>
                  </div>
                </div>

                <span className="apt-bk-card-box-11">
                  🎟️ {activePaymentAppointment.queue_code || `STT-${String(activePaymentAppointment.queue_number || 1).padStart(2, '0')}`}
                </span>
              </div>

              {/* THÔNG TIN TÓM TẮT CA ĐẶT */}
              <div className="apt-bk-card-box-12">
                <div className="apt-bk-flex-between-5">
                  <span className="apt-bk-text-16">Bé thú cưng:</span>
                  <strong>{activePaymentAppointment.pet_name} ({activePaymentAppointment.pet_species})</strong>
                </div>
                <div className="apt-bk-flex-between-5">
                  <span className="apt-bk-text-16">Bác sĩ phụ trách:</span>
                  <strong>{activePaymentAppointment.doctor_name || doctorName}</strong>
                </div>
                <div className="apt-bk-flex-between-5">
                  <span className="apt-bk-text-16">Ngày và ca khám:</span>
                  <strong className="apt-bk-text-17">
                    {formatDateVN(activePaymentAppointment.appointment_date)} ({activePaymentAppointment.appointment_time})
                  </strong>
                </div>
                <div className="apt-bk-flex-between-6">
                  <span className="apt-bk-text-16">Phí giữ chỗ khám:</span>
                  <strong className="apt-bk-text-18">
                    {(activePaymentAppointment.payment_amount || 200000).toLocaleString('vi-VN')} VNĐ
                    {activePaymentAppointment.is_test_payment &&
                      activePaymentAppointment.qr_amount &&
                      activePaymentAppointment.qr_amount !== activePaymentAppointment.payment_amount && (
                        <span className="qr-md-test-badge">
                          TEST · QR {activePaymentAppointment.qr_amount.toLocaleString('vi-VN')}đ
                        </span>
                      )}
                  </strong>
                </div>
              </div>

              {/* HIỂN THỊ MÃ VIETQR HOẶC XÁC NHẬN ĐÃ THANH TOÁN */}
              {activePaymentAppointment.payment_status === 'paid' ? (
                <div className="apt-bk-card-box-13">
                  <CheckCircle2 size={42} className="apt-bk-text-19" />
                  <h4 className="apt-bk-text-20">
                    Đã thanh toán và giữ chỗ thành công!
                  </h4>
                  <p className="apt-bk-text-21">
                    Số thứ tự <strong>{activePaymentAppointment.queue_code}</strong> đã được chuyển thẳng vào màn hình trực của Bác sĩ. Bạn có thể theo dõi trạng thái gọi khám và kết quả Bác sĩ tại mục <strong>Lịch sử</strong>.
                  </p>
                </div>
              ) : activeIsCancelled ? (
                <div className="apt-bk-cancelled-box">
                  <AlertCircle size={34} />
                  <h4>Lịch hẹn đã bị hủy</h4>
                  <div>
                    {activePaymentAppointment.cancel_reason || 'Quá 10 phút chưa thanh toán nên hệ thống đã tự động hủy lịch và giải phóng chỗ.'}
                    {' '}Mã QR không còn hiệu lực, vui lòng <strong>không chuyển khoản</strong>. Hãy đặt lịch mới ở form bên trái.
                  </div>
                </div>
              ) : (
                <div className="apt-bk-block-5">
                  <div className="apt-bk-card-box-14">
                    {activePaymentAppointment.payment_qr_url ? (
                      <img
                        src={activePaymentAppointment.payment_qr_url}
                        alt="Mã thanh toán VietQR Bệnh viện PawDerm"
                        className="apt-bk-size-box-1"
                      />
                    ) : (
                      <div className="apt-bk-flex-between-7">
                        <QrCode size={64} className="apt-bk-text-5" />
                      </div>
                    )}
                  </div>

                  <div className="apt-bk-text-22">
                    Nội dung CK tự động: <strong className="apt-bk-text-23">{activePaymentAppointment.payment_memo || `PAWDERM ${activePaymentAppointment.id}`}</strong>
                  </div>

                  <div className="apt-bk-flex-row-15">
                    <button
                      type="button"
                      onClick={() => setShowPaymentModal(true)}
                      className="btn-primary-gradient apt-bk-flex-between-8"
                    >
                      <QrCode size={16} />
                      <span>Mở mã QR thanh toán</span>
                    </button>
                    <button
                      type="button"
                      onClick={handleCancelActiveAppointment}
                      disabled={cancellingActive}
                      className="btn-filter-pill qr-md-flex-row-10 qr-md-btn-cancel"
                    >
                      <span>{cancellingActive ? 'Đang hủy...' : '✕ Hủy lịch'}</span>
                    </button>
                  </div>

                  {qrRemainingSec !== null && (
                    <div className="apt-bk-qr-countdown">
                      ⏳ Tự động hủy lịch nếu chưa thanh toán sau <strong>{formatMMSS(qrRemainingSec)}</strong>
                    </div>
                  )}
                </div>
              )}

              {/* NÚT CHUYỂN QUA TRANG LỊCH SỬ KHÁM */}
              {onGoToHistory && (
                <button
                  type="button"
                  onClick={() => onGoToHistory('appointments')}
                  className="apt-bk-flex-between-10"
                >
                  <History size={16} />
                  <span>Xem lịch đặt khám và kết quả</span>
                  <ArrowRight size={15} />
                </button>
              )}
            </div>
          ) : (
            <div className="card apt-bk-card-box-15">
              <div className="apt-bk-flex-row-16">
                <div className="apt-bk-flex-between-11">
                  <QrCode size={22} />
                </div>
                <div>
                  <h3 className="apt-bk-text-24">Cổng cấp số STT và VietQR</h3>
                  <span className="apt-bk-text-7">Mã QR giữ chỗ sẽ hiển thị tại đây ngay sau khi đặt lịch</span>
                </div>
              </div>

              <div className="apt-bk-card-box-16">
                <div className="apt-bk-block-6">
                  <strong>1. Chọn ca khám khả dụng:</strong> Các khung giờ đã qua trong ngày sẽ tự động khóa và tự nhảy sang khung giờ gần nhất.
                </div>
                <div className="apt-bk-block-6">
                  <strong>2. Quét mã VietQR trong 10 phút:</strong> Hệ thống tạo mã QR tự động kèm số tiền và nội dung chuyển khoản chuẩn.
                </div>
                <div>
                  <strong>3. Theo dõi tại mục Lịch sử:</strong> Toàn bộ lịch sử đặt khám, trạng thái gọi số STT và kết quả Bác sĩ được lưu trữ tập trung tại trang <strong>Lịch sử</strong>.
                </div>
              </div>

              {onGoToHistory && (
                <button
                  type="button"
                  onClick={() => onGoToHistory('appointments')}
                  className="apt-bk-flex-between-12"
                >
                  <History size={16} />
                  <span>Xem lịch đặt khám ({appointments.length})</span>
                  <ArrowRight size={15} />
                </button>
              )}
            </div>
          )}
        </div>
      </div>

      {/* CỬA SỔ MODAL QUÉT MÃ VIETQR THANH TOÁN THỜI GIAN THỰC 10 PHÚT */}
      <PaymentQrModal
        isOpen={showPaymentModal}
        appointment={activePaymentAppointment}
        onClose={() => setShowPaymentModal(false)}
        onPaymentSuccess={() => {
          loadAppointments();
          loadSlotAvailability(appointmentDate);
        }}
        onCancelled={() => {
          loadAppointments();
          loadSlotAvailability(appointmentDate);
        }}
      />
    </div>
  );
}
