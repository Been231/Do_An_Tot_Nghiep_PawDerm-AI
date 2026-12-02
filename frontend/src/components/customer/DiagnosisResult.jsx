import React from 'react';
import { CalendarCheck } from 'lucide-react';
import ExportPdfButton from '../common/ExportPdfButton';
import '../../styles/diagnosisPortal.css';

export default function DiagnosisResult({ diagnosisResult, pet, owner, imageUrl, onBookAppointment, onOpenGuide }) {
  if (!diagnosisResult) {
    return (
      <div className="card diag-result-clean-card animate-fadeIn dg-res-flex-between-1">
        <div className="dg-res-flex-between-2">
          🐾
        </div>
        <h3 className="dg-res-text-1">
          Sẵn sàng chẩn đoán AI
        </h3>
        <p className="dg-res-text-2">
          Vui lòng tải ảnh lên hoặc chụp trực tiếp bằng camera ở khung bên trái, chọn các triệu chứng quan sát được và nhấn <strong>"Bắt đầu chẩn đoán AI"</strong> để xem kết quả phân tích.
        </p>
      </div>
    );
  }

  const result = diagnosisResult;

  // TRƯỜNG HỢP ĐẶC BIỆT: ẢNH KHÔNG PHẢI THÚ CƯNG (HOA QUẢ, ĐỒ VẬT, NGƯỜI, BỀ MẶT PHẲNG)
  if (result.disease_key === 'unrecognized_image' || result.is_valid_image === false) {
    return (
      <div className="card diag-result-clean-card animate-fadeIn dg-res-card-box-1">
        <div className="card-header-clean dg-res-flex-between-3">
          <h3 className="card-title-plain dg-res-flex-row-1">
            <span>⚠️</span> Cảnh Báo Tính Hợp Lệ Của Ảnh
          </h3>
          <span className="dg-res-card-box-2">
            AI Gatekeeper Guardrail
          </span>
        </div>

        <div className="result-main-disease-row dg-res-flex-row-2">
          <div className="dg-res-flex-between-4">
            !
          </div>
          <h2 className="result-disease-name dg-res-text-3">
            {result.disease_name_vi || 'Ảnh không hợp lệ / Không nhận diện được thú cưng'}
          </h2>
        </div>

        <div className="dg-res-card-box-3">
          <p className="dg-res-text-4">
            {result.description || result.cause}
          </p>
          <div className="dg-res-text-5">
            {result.warning}
          </div>
        </div>

        {/* HƯỚNG DẪN CHỤP LẠI ẢNH CHUẨN Y TẾ */}
        <div className="result-text-sections mt-4">
          <div className="text-section-item">
            <strong className="text-section-title dg-res-text-6">
              📸 Hướng dẫn chụp ảnh vùng da cho bé cưng chuẩn y tế:
            </strong>
            <ul className="dg-res-text-7">
              {(result.home_first_aid && result.home_first_aid.length > 0 ? result.home_first_aid : [
                'Đưa camera lại gần vùng da bị tổn thương của bé cún/mèo (khoảng cách 15 - 20cm).',
                'Vén nhẹ lớp lông xung quanh để lộ rõ bề mặt da bị ửng đỏ, rụng lông hoặc đóng vảy.',
                'Chọn nơi đủ ánh sáng tự nhiên hoặc bật đèn flash để ảnh có độ nét cao nhất.',
                'Nhấn nút bên dưới để xem khung căn góc chụp chuẩn y tế.'
              ]).map((tip, idx) => (
                <li key={idx} className="dg-res-block-1">{tip}</li>
              ))}
            </ul>
          </div>
        </div>

        {/* NÚT MỞ MODAL HƯỚNG DẪN CĂN GÓC */}
        {onOpenGuide && (
          <div className="mt-4 pt-3 dg-res-block-2">
            <button
              type="button"
              className="btn-terracotta-full dg-res-flex-between-5"
             
              onClick={onOpenGuide}
            >
              <span>📸 Mở Khung Hướng Dẫn Căn Góc Chụp Chuẩn Y Tế</span>
            </button>
          </div>
        )}
      </div>
    );
  }


  const confidenceVal = Number(result.confidence) || 86.5;
  const radius = 38;
  const circumference = 2 * Math.PI * radius;
  const strokeDashoffset = circumference - (confidenceVal / 100) * circumference;

  // Xử lý xác suất hiển thị 4 cột chuẩn: Bệnh nấm da, Bệnh ghẻ da, Ve ghẻ, Khỏe mạnh
  const probs = result.probabilities && result.probabilities.length >= 4 ? result.probabilities : [
    { label: 'Bệnh nấm da', percent: 86.5, color: '#C86438' },
    { label: 'Bệnh ghẻ da', percent: 10.2, color: '#D4A373' },
    { label: 'Ve ghẻ', percent: 2.5, color: '#94A3B8' },
    { label: 'Khỏe mạnh', percent: 0.8, color: '#10B981' }
  ];

  return (
    <div className="card diag-result-clean-card animate-fadeIn">
      {/* TIÊU ĐỀ THẺ: KẾT QUẢ CHẨN ĐOÁN (KHÔNG ICON) */}
      <div className="card-header-clean result-header-with-action">
        <h3 className="card-title-plain">Kết quả chẩn đoán</h3>
        <ExportPdfButton
          id="btn-export-pdf-result"
          record={result}
          pet={pet}
          owner={owner}
          imageUrl={imageUrl}
          compact
        />
      </div>

      {/* DÒNG TÊN BỆNH KÈM DẤU TICK XANH LÁ */}
      <div className="result-main-disease-row">
        <div className="green-check-icon">✓</div>
        <h2 className="result-disease-name">{result.disease_name_vi}</h2>
      </div>

      {/* KHỐI ĐỘ TIN CẬY & BIỂU ĐỒ CỘT DỌC (4 CỘT) */}
      <div className="result-metrics-grid">
        {/* Cột trái: AI Confidence Donut Gauge */}
        <div className="metrics-confidence-col">
          <span className="metrics-sub-title">AI Confidence</span>
          <div className="donut-gauge-wrapper">
            <svg className="donut-gauge-svg" viewBox="0 0 100 100">
              <circle cx="50" cy="50" r={radius} className="donut-track" />
              <circle
                cx="50"
                cy="50"
                r={radius}
                className="donut-fill"
                strokeDasharray={circumference}
                strokeDashoffset={strokeDashoffset}
              />
            </svg>
            <span className="donut-center-text">{confidenceVal}%</span>
          </div>
          <span className="donut-bottom-caption">{confidenceVal}% tin cậy</span>
        </div>

        {/* Cột phải: Huy hiệu Bác sĩ xác nhận & Biểu đồ cột dọc */}
        <div className="metrics-bars-col">
          {result?.review_status === 'agreed' ? (
            <div className="doctor-verified-badge-pill agreed" title="Bác sĩ thú y đã đồng thuận với kết quả AI">
              <span>🛡️ Đã được Bác sĩ xác nhận ✍️</span>
            </div>
          ) : result?.review_status === 'corrected' ? (
            <div className="doctor-verified-badge-pill corrected" title="Bác sĩ đã đính chính lại chẩn đoán">
              <span>🩺 Bác sĩ đính chính: {result.doctor_corrected_disease || 'Xem kết quả mới'}</span>
            </div>
          ) : (
            <div className="doctor-verified-badge-pill pending" title="Ca bệnh đang chờ bác sĩ chuyên khoa thẩm định">
              <span>⏳ Đang chờ Bác sĩ thẩm định lâm sàng</span>
            </div>
          )}

          <span className="metrics-sub-title mt-3">Xác xuất các loại bệnh</span>
          <div className="v-barchart-container">
            {probs.slice(0, 4).map((item, idx) => {
              const barHeight = Math.max(item.percent * 0.85, 3);
              return (
                <div key={idx} className="v-bar-col">
                  <span className="v-bar-percent">{item.percent}%</span>
                  <div className="v-bar-track">
                    <div
                      className={`v-bar-fill ${idx === 0 ? 'primary' : idx === 1 ? 'secondary' : idx === 2 ? 'tertiary' : 'healthy'}`}
                      style={{ height: `${barHeight}px` }}
                    ></div>
                  </div>
                  <span className="v-bar-label">{item.label}</span>
                </div>
              );
            })}
          </div>
        </div>
      </div>

      {/* MÔ TẢ, LƯU Ý, MẸO SƠ CỨU (KHÔNG ICON, CHỮ ĐẦM ẤM DỄ CHỊU) */}
      <div className="result-text-sections mt-4">
        <div className="text-section-item">
          <strong className="text-section-title">Mô tả</strong>
          <p className="text-section-desc">
            {result.description || result.cause || 'Tổn thương da khô, rụng lông hình tròn, ngứa ngáy dữ dội.'}
          </p>
        </div>

        <div className="text-section-item mt-3">
          <strong className="text-section-title">Lưu ý</strong>
          <p className="text-section-desc">
            {result.warning || (result.emergency_signs && result.emergency_signs[0]) || 'Tham khảo ý kiến Bác sĩ thú y để có phác đồ điều trị cụ thể.'}
          </p>
        </div>

        <div className="text-section-item mt-3">
          <strong className="text-section-title">Mẹo sơ cứu tại nhà</strong>
          <p className="text-section-desc">
            {result.first_aid || (result.home_first_aid && result.home_first_aid.join('. ')) || 'Sơ cứu: Vệ sinh vùng tổn thương bằng dung dịch sát khuẩn. Tránh để Milo gãi hoặc liếm vùng bị bệnh. Cách ly Milo khỏi vật nuôi khác.'}
          </p>
        </div>
      </div>

      {/* NÚT TẮT ĐẶT LỊCH KHÁM BỆNH VIỆN CHO BÉ */}
      {onBookAppointment && (
        <div className="result-booking-action mt-4 pt-3 dg-res-block-3">
          <button
            type="button"
            id="btn-shortcut-book-apt"
            className="btn-terracotta-full dg-res-flex-between-6"
           
            onClick={() => onBookAppointment({
              pet,
              diseaseName: result.disease_name_vi,
              ai_diagnosis_id: result.id || '',
              ai_disease_name: result.disease_name_vi,
              ai_confidence: Number(confidenceVal) || result.confidence || 0,
              ai_image_url: imageUrl || result.image_url || '',
              ai_probabilities: result.probabilities || [],
              ai_severity: result.severity_level || '',
              notes: `Chẩn đoán AI phát hiện nguy cơ: ${result.disease_name_vi} (Độ tin cậy: ${confidenceVal}%). Cần bác sĩ kiểm tra và soi da trực tiếp.`
            })}
          >
            <CalendarCheck size={18} />
            <span>Đặt Lịch Khám Tại Bệnh Viện PawDerm Cho Bé Ngay</span>
          </button>
        </div>
      )}
    </div>
  );
}
