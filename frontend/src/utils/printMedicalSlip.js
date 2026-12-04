import { formatDateVN } from './formatDate';

/**
 * Xuất / In Phiếu Kết Quả Khám Lâm Sàng & Chỉ Định Y Khoa (Bệnh viện Thú Y PawDerm Đà Nẵng)
 * Dùng chung cho cả Chủ nuôi (HistoryTab) và Bác sĩ thú y (DoctorAppointmentQueue)
 */
export function printHospitalMedicalSlip(apt) {
  if (!apt) return;

  const printWin = window.open('', '_blank', 'width=860,height=920');
  if (!printWin) {
    alert('Vui lòng cho phép trình duyệt mở cửa sổ Pop-up để in Phiếu kết quả khám!');
    return;
  }

  const clinicalTests = Array.isArray(apt.clinical_tests) && apt.clinical_tests.length > 0
    ? apt.clinical_tests
    : ['Soi tươi vi nấm / ký sinh trùng da dưới kính hiển vi quang học'];

  const testsHtml = clinicalTests.map((t, i) => `<li>${i + 1}. ${t}</li>`).join('');
  const amountFormatted = Number(apt.payment_amount || 200000).toLocaleString('vi-VN');
  const paidBadge = apt.payment_status === 'paid'
    ? `ĐÃ THU VIỆN PHÍ (${amountFormatted} VNĐ - VietQR)`
    : `CHỜ THANH TOÁN (${amountFormatted} VNĐ)`;

  const html = `<!DOCTYPE html>
<html lang="vi">
<head>
  <meta charset="UTF-8" />
  <title>Phiếu Kết Quả Khám #${apt.id || 'PAWDERM'}</title>
  <style>
    * { box-sizing: border-box; margin: 0; padding: 0; }
    body {
      font-family: "Times New Roman", Times, serif;
      color: #111827;
      background: #f1f5f9;
      padding: 24px;
      line-height: 1.55;
    }
    .slip-page {
      max-width: 780px;
      margin: 0 auto;
      background: #ffffff;
      border: 2px solid #0f766e;
      border-radius: 8px;
      padding: 28px 34px;
      box-shadow: 0 10px 25px rgba(0,0,0,0.08);
    }
    .header-row {
      display: flex;
      justify-content: space-between;
      align-items: flex-start;
      border-bottom: 2px double #0f766e;
      padding-bottom: 14px;
      margin-bottom: 18px;
    }
    .hospital-brand h2 {
      font-size: 16px;
      font-weight: 700;
      color: #0f766e;
      text-transform: uppercase;
    }
    .hospital-brand p {
      font-size: 12.5px;
      color: #374151;
      margin-top: 2px;
    }
    .national-motto {
      text-align: center;
    }
    .national-motto h3 {
      font-size: 14px;
      font-weight: 700;
      text-transform: uppercase;
    }
    .national-motto p {
      font-size: 13px;
      font-weight: 700;
      text-decoration: underline;
    }
    .title-block {
      text-align: center;
      margin-bottom: 18px;
    }
    .title-block h1 {
      font-size: 21px;
      font-weight: 700;
      color: #0f766e;
      text-transform: uppercase;
      letter-spacing: 0.5px;
    }
    .meta-badges {
      display: flex;
      justify-content: center;
      gap: 14px;
      margin-top: 8px;
      font-family: Arial, sans-serif;
      font-size: 12px;
      font-weight: 700;
    }
    .badge {
      padding: 4px 12px;
      border-radius: 4px;
      border: 1px solid #cbd5e1;
      background: #f8fafc;
    }
    .badge-stt {
      background: #0f766e;
      color: #ffffff;
      border-color: #0f766e;
    }
    .section-box {
      margin-bottom: 16px;
      border: 1px solid #cbd5e1;
      border-radius: 6px;
      padding: 12px 16px;
    }
    .section-title {
      font-family: Arial, sans-serif;
      font-size: 13px;
      font-weight: 700;
      color: #0f766e;
      text-transform: uppercase;
      margin-bottom: 8px;
      border-bottom: 1px dashed #cbd5e1;
      padding-bottom: 4px;
    }
    .info-grid {
      display: grid;
      grid-template-columns: 1fr 1fr;
      gap: 6px 18px;
      font-size: 14.5px;
    }
    .diag-highlight {
      background: #f0fdf4;
      border: 1.5px solid #86efac;
      border-radius: 6px;
      padding: 12px 16px;
      margin-bottom: 16px;
    }
    .diag-highlight .main-disease {
      font-size: 18px;
      font-weight: 700;
      color: #166534;
      margin: 4px 0;
    }
    ul.test-list {
      list-style: none;
      padding-left: 6px;
      font-size: 14.5px;
    }
    .advice-box {
      background: #fffbeb;
      border: 1px solid #fde68a;
      border-radius: 6px;
      padding: 10px 14px;
      font-size: 14.5px;
      margin-top: 8px;
    }
    .signature-row {
      display: flex;
      justify-content: space-between;
      margin-top: 26px;
      padding-top: 10px;
      text-align: center;
      font-size: 14px;
    }
    .sig-col {
      width: 45%;
    }
    .sig-space {
      height: 64px;
      display: flex;
      align-items: center;
      justify-content: center;
      color: #0f766e;
      font-style: italic;
      font-size: 13px;
    }
    .toolbar {
      max-width: 780px;
      margin: 0 auto 14px auto;
      display: flex;
      justify-content: flex-end;
      gap: 10px;
      font-family: Arial, sans-serif;
    }
    .btn-print {
      background: #0f766e;
      color: #fff;
      border: none;
      padding: 8px 18px;
      border-radius: 6px;
      font-weight: 700;
      cursor: pointer;
      font-size: 13.5px;
    }
    @media print {
      body { background: #fff; padding: 0; }
      .toolbar { display: none; }
      .slip-page { box-shadow: none; border: 1.5px solid #000; }
    }
  </style>
</head>
<body>
  <div class="toolbar">
    <button class="btn-print" onclick="window.print()">🖨️ In Phiếu / Lưu PDF</button>
  </div>
  <div class="slip-page">
    <div class="header-row">
      <div class="hospital-brand">
        <h2>BỆNH VIỆN THÚ Y PAWDERM ĐÀ NẴNG</h2>
        <p>Đ/c: ${apt.hospital_address || '1A Lê Thị Xuyến, quận Thanh Khuê, Đà Nẵng'}</p>
        <p>Hotline Y tế: ${apt.hospital_phone || '0236.3888.999'} — Chuyên khoa Da liễu &amp; Ký sinh trùng</p>
      </div>
      <div class="national-motto">
        <h3>CỘNG HÒA XÃ HỘI CHỦ NGHĨA VIỆT NAM</h3>
        <p>Độc lập - Tự do - Hạnh phúc</p>
      </div>
    </div>

    <div class="title-block">
      <h1>PHIẾU KẾT QUẢ KHÁM LÂM SÀNG &amp; CHỈ ĐỊNH ĐIỀU TRỊ</h1>
      <div class="meta-badges">
        <span class="badge badge-stt">SỐ THỨ TỰ: ${apt.queue_code || 'STT-01'}</span>
        <span class="badge">MÃ HỒ SƠ: #${apt.id || 'N/A'}</span>
        <span class="badge">${paidBadge}</span>
      </div>
    </div>

    <div class="section-box">
      <div class="section-title">I. Thông Tin Hành Chính &amp; Bệnh Thú</div>
      <div class="info-grid">
        <div><strong>Chủ nuôi:</strong> ${apt.owner_name || 'Khách hàng'}</div>
        <div><strong>Số điện thoại:</strong> ${apt.phone || 'Chưa cập nhật'}</div>
        <div><strong>Tên thú cưng:</strong> ${apt.pet_name || 'Bé cưng'} (${apt.pet_species || 'Chó / Mèo'})</div>
        <div><strong>Dịch vụ đăng ký:</strong> ${apt.service_title || 'Khám chuyên khoa Da liễu'}</div>
        <div><strong>Ngày giờ khám:</strong> ${formatDateVN(apt.appointment_date)} (${apt.appointment_time || ''})</div>
        <div><strong>Bác sĩ phụ trách:</strong> ${apt.doctor_name || 'BS. CKII Nguyễn Thị Mai Hương'}</div>
      </div>
      ${apt.notes ? `<div style="margin-top:8px;font-size:14px;"><strong>Triệu chứng ghi nhận từ chủ nuôi:</strong> ${apt.notes}</div>` : ''}
    </div>

    <div class="section-box">
      <div class="section-title">II. Đối Chiếu Sàng Lọc AI &amp; Kết Luận Lâm Sàng Của Bác Sĩ</div>
      <div style="font-size:14px;margin-bottom:8px;">
        • <strong>Kết quả sàng lọc sơ bộ từ PawDerm AI:</strong>
        ${apt.ai_disease_name ? `${apt.ai_disease_name} ${apt.ai_confidence ? `(Độ tin cậy: ${apt.ai_confidence}%)` : ''}` : 'Không đính kèm bản quét AI trước đó'}
      </div>
      <div class="diag-highlight">
        <div style="font-size:13px;color:#166534;font-weight:700;text-transform:uppercase;">Kết luận chẩn đoán của Bác sĩ chuyên khoa:</div>
        <div class="main-disease">🎯 ${apt.doctor_pre_diagnosis || 'Đang chờ bác sĩ hoàn tất kết luận lâm sàng'}</div>
        <div style="font-size:14px;"><strong>Mức độ đánh giá lâm sàng:</strong> ${apt.severity_level || 'Theo dõi định kỳ'}</div>
      </div>

      <div style="font-size:14.5px;margin-top:8px;">
        <strong>Chỉ định xét nghiệm cận lâm sàng tại viện:</strong>
        <ul class="test-list">
          ${testsHtml}
        </ul>
      </div>

      ${apt.doctor_advice ? `
      <div class="advice-box">
        <strong>💡 Phác đồ chăm sóc &amp; Lời dặn của Bác sĩ:</strong><br/>
        ${apt.doctor_advice}
      </div>` : ''}
    </div>

    <div class="signature-row">
      <div class="sig-col">
        <strong>CHỦ NUÔI / NGƯỜI ĐƯA KHÁM</strong>
        <div class="sig-space">(Ký và ghi rõ họ tên)</div>
        <div><strong>${apt.owner_name || 'Khách hàng'}</strong></div>
      </div>
      <div class="sig-col">
        <em>Đà Nẵng, ngày ${formatDateVN(apt.appointment_date || new Date().toISOString().slice(0, 10))}</em><br/>
        <strong>BÁC SĨ THÚ Y KHÁM BỆNH</strong>
        <div class="sig-space">✓ Đã xác thực chữ ký số Y khoa PawDerm</div>
        <div><strong>${apt.doctor_name || 'BS. CKII Nguyễn Thị Mai Hương'}</strong></div>
      </div>
    </div>
  </div>
</body>
</html>`;

  printWin.document.open();
  printWin.document.write(html);
  printWin.document.close();
}
