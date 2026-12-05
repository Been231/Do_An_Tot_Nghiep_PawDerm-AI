import { formatDateVN } from './formatDate';

/**
 * In Phiếu Kết Quả Khám Bệnh & Đơn Thuốc (Bệnh viện Thú Y PawDerm Đà Nẵng) — khổ A4.
 * Dùng chung cho Chủ nuôi (HistoryTab) và Bác sĩ thú y (Phòng khám, Hồ sơ đã khám).
 *
 *  - printHospitalMedicalSlip(apt): phiếu kết quả khám đầy đủ
 *      (hành chính, hỏi bệnh, khám lâm sàng, hình ảnh AI, xét nghiệm, chẩn đoán, điều trị, tái khám)
 *  - printPrescription(apt): đơn thuốc riêng để giao cho chủ nuôi / quầy thuốc
 *  - printPaymentReceipt(apt): biên lai thu viện phí (khách hàng & quản trị viên dùng chung)
 */

const HOSPITAL_NAME = 'BỆNH VIỆN THÚ Y PAWDERM ĐÀ NẴNG';
const DEFAULT_ADDRESS = '1A Lê Thị Xuyến, quận Thanh Khê, Đà Nẵng';
const DEFAULT_PHONE = '0795477302';

function esc(value) {
  return String(value ?? '')
    .replace(/&/g, '&amp;')
    .replace(/</g, '&lt;')
    .replace(/>/g, '&gt;')
    .replace(/"/g, '&quot;')
    .replace(/'/g, '&#39;');
}

const nl2br = (value) => esc(value).replace(/\n/g, '<br/>');

function fmtDateTime(iso) {
  if (!iso) return '';
  const d = new Date(iso);
  if (Number.isNaN(d.getTime())) return formatDateVN(iso);
  const pad = (n) => String(n).padStart(2, '0');
  return `${pad(d.getHours())}:${pad(d.getMinutes())} ${pad(d.getDate())}/${pad(d.getMonth() + 1)}/${d.getFullYear()}`;
}

function signDate(apt) {
  const src = apt.completed_at || apt.confirmed_at;
  const d = src ? new Date(src) : new Date();
  const ok = !Number.isNaN(d.getTime());
  const day = ok ? d : new Date();
  return `Đà Nẵng, ngày ${day.getDate()} tháng ${day.getMonth() + 1} năm ${day.getFullYear()}`;
}

const BASE_CSS = `
  * { box-sizing: border-box; margin: 0; padding: 0; }
  body { font-family: "Times New Roman", Times, serif; color: #111827; background: #f1f5f9; padding: 24px; line-height: 1.5; font-size: 14px; }
  .page { width: 210mm; min-height: 297mm; margin: 0 auto; background: #fff; padding: 14mm 15mm; box-shadow: 0 10px 25px rgba(0,0,0,0.08); }
  .head { display: flex; justify-content: space-between; align-items: flex-start; border-bottom: 2px double #0f766e; padding-bottom: 10px; margin-bottom: 12px; gap: 16px; }
  .brand h2 { font-size: 15px; color: #0f766e; text-transform: uppercase; }
  .brand p { font-size: 12px; color: #374151; }
  .motto { text-align: center; }
  .motto h3 { font-size: 13px; text-transform: uppercase; }
  .motto p { font-size: 12.5px; font-weight: 700; text-decoration: underline; }
  .title { text-align: center; margin: 6px 0 12px; }
  .title h1 { font-size: 20px; color: #0f766e; text-transform: uppercase; letter-spacing: .3px; }
  .meta { display: flex; justify-content: center; gap: 10px; margin-top: 6px; font-family: Arial, sans-serif; font-size: 11.5px; font-weight: 700; flex-wrap: wrap; }
  .meta span { padding: 3px 10px; border: 1px solid #cbd5e1; border-radius: 4px; background: #f8fafc; }
  .meta .stt { background: #0f766e; color: #fff; border-color: #0f766e; }
  .sec { border: 1px solid #cbd5e1; border-radius: 6px; padding: 9px 13px; margin-bottom: 10px; page-break-inside: avoid; }
  .sec-t { font-family: Arial, sans-serif; font-size: 12.5px; font-weight: 700; color: #0f766e; text-transform: uppercase; border-bottom: 1px dashed #cbd5e1; padding-bottom: 3px; margin-bottom: 6px; }
  .grid { display: grid; grid-template-columns: 1fr 1fr; gap: 3px 18px; }
  .page.receipt { width: 148mm; min-height: 0; padding: 10mm 11mm; }
  .page.receipt .head { flex-direction: column; align-items: center; text-align: center; gap: 6px; }
  .rc-table { width: 100%; border-collapse: collapse; margin-top: 4px; font-size: 13.5px; }
  .rc-table td { padding: 5px 6px; border-bottom: 1px dotted #cbd5e1; vertical-align: top; }
  .rc-table td:first-child { width: 38%; color: #374151; }
  .rc-total { display: flex; justify-content: space-between; align-items: center; margin-top: 12px; padding: 10px 12px; border: 2px solid #0f766e; border-radius: 6px; font-size: 15px; }
  .rc-total strong { font-size: 19px; color: #0f766e; }
  .rc-status { margin: 10px auto 0; width: fit-content; padding: 4px 14px; border-radius: 4px; font-family: Arial, sans-serif; font-weight: 700; font-size: 12.5px; }
  .rc-status.ok { color: #047857; border: 2px solid #047857; }
  .rc-status.wait { color: #b45309; border: 2px solid #b45309; }
  .grid3 { display: grid; grid-template-columns: repeat(3, 1fr); gap: 3px 14px; }
  .muted { color: #6b7280; }
  .warn { color: #b91c1c; font-weight: 700; }
  table { width: 100%; border-collapse: collapse; font-size: 13.5px; }
  th, td { border: 1px solid #cbd5e1; padding: 4px 7px; text-align: left; vertical-align: top; }
  th { background: #f0fdfa; font-family: Arial, sans-serif; font-size: 12px; }
  .dx { background: #f0fdf4; border: 1.5px solid #86efac; border-radius: 6px; padding: 8px 12px; margin: 4px 0 6px; }
  .dx .main { font-size: 17px; font-weight: 700; color: #166534; }
  .advice { background: #fffbeb; border: 1px solid #fde68a; border-radius: 6px; padding: 7px 11px; margin-top: 6px; }
  .ai-row { display: flex; gap: 12px; align-items: flex-start; }
  .ai-row img { width: 120px; height: 90px; object-fit: cover; border: 1px solid #cbd5e1; border-radius: 4px; }
  .sign { display: flex; justify-content: space-between; margin-top: 18px; text-align: center; page-break-inside: avoid; }
  .sign > div { width: 45%; }
  .sign .space { height: 62px; display: flex; align-items: center; justify-content: center; color: #0f766e; font-style: italic; font-size: 12.5px; }
  .toolbar { width: 210mm; margin: 0 auto 12px; display: flex; justify-content: flex-end; gap: 8px; font-family: Arial, sans-serif; }
  .toolbar button { background: #0f766e; color: #fff; border: 0; padding: 8px 18px; border-radius: 6px; font-weight: 700; cursor: pointer; font-size: 13px; }
  .toolbar button.ghost { background: #fff; color: #0f766e; border: 1px solid #0f766e; }
  @page { size: A4; margin: 0; }
  @media print {
    body { background: #fff; padding: 0; }
    .toolbar { display: none; }
    .page { box-shadow: none; width: auto; min-height: auto; }
  }
`;

function header(apt) {
  return `
  <div class="head">
    <div class="brand">
      <h2>${HOSPITAL_NAME}</h2>
      <p>Đ/c: ${esc(apt.hospital_address || DEFAULT_ADDRESS)}</p>
      <p>Hotline: ${esc(apt.hospital_phone || DEFAULT_PHONE)} — Chuyên khoa Da liễu &amp; Ký sinh trùng</p>
    </div>
    <div class="motto">
      <h3>Cộng hòa xã hội chủ nghĩa Việt Nam</h3>
      <p>Độc lập - Tự do - Hạnh phúc</p>
    </div>
  </div>`;
}

function patientBlock(apt, exam) {
  const v = exam.vitals || {};
  return `
  <div class="sec">
    <div class="sec-t">I. Thông tin hành chính</div>
    <div class="grid">
      <div><strong>Chủ nuôi:</strong> ${esc(apt.owner_name || 'Khách hàng')}</div>
      <div><strong>Số điện thoại:</strong> ${esc(apt.phone || '—')}</div>
      <div><strong>Tên thú cưng:</strong> ${esc(apt.pet_name || 'Bé cưng')} (${esc(apt.pet_species || 'Chó / Mèo')})</div>
      <div><strong>Cân nặng:</strong> ${v.weight ? `${esc(v.weight)} kg` : '—'}</div>
      <div><strong>Dịch vụ:</strong> ${esc(apt.service_title || 'Khám chuyên khoa Da liễu')}</div>
      <div><strong>Ngày khám:</strong> ${esc(formatDateVN(apt.appointment_date))} (${esc(apt.appointment_time || '')})</div>
    </div>
  </div>`;
}

function signature(apt, leftTitle = 'Chủ nuôi / Người đưa khám') {
  return `
  <div class="sign">
    <div>
      <strong>${leftTitle.toUpperCase()}</strong>
      <div class="space">(Ký, ghi rõ họ tên)</div>
      <div><strong>${esc(apt.owner_name || '')}</strong></div>
    </div>
    <div>
      <em>${signDate(apt)}</em><br/>
      <strong>BÁC SĨ KHÁM BỆNH</strong>
      <div class="space">(Ký, ghi rõ họ tên)</div>
      <div><strong>${esc(apt.doctor_name || 'Bác sĩ thú y')}</strong></div>
    </div>
  </div>`;
}

function prescriptionTable(exam, apt) {
  const rows = (exam.prescriptions || []).filter(p => p && String(p.drug || '').trim());
  if (rows.length === 0) {
    return apt.doctor_prescription_notes
      ? `<div>${nl2br(apt.doctor_prescription_notes)}</div>`
      : '<div class="muted">Không kê đơn thuốc.</div>';
  }
  return `
  <table>
    <thead><tr><th style="width:28px">STT</th><th>Tên thuốc</th><th>Liều dùng</th><th>Cách dùng</th><th style="width:60px">Số ngày</th><th style="width:70px">Số lượng</th></tr></thead>
    <tbody>
      ${rows.map((p, i) => `<tr>
        <td>${i + 1}</td><td><strong>${esc(p.drug)}</strong></td><td>${esc(p.dosage)}</td>
        <td>${esc(p.usage)}</td><td>${esc(p.days)}</td><td>${esc(p.quantity)}</td></tr>`).join('')}
    </tbody>
  </table>`;
}

function followUp(exam) {
  if (!exam.follow_up_date) return '';
  return `<div style="margin-top:6px"><strong>Hẹn tái khám:</strong> ${esc(formatDateVN(exam.follow_up_date))}${exam.follow_up_note ? ` — ${esc(exam.follow_up_note)}` : ''}</div>`;
}

function openPrintWindow(title, body, pageClass = '') {
  const win = window.open('', '_blank', 'width=900,height=960');
  if (!win) {
    alert('Vui lòng cho phép trình duyệt mở cửa sổ Pop-up để in phiếu!');
    return;
  }
  win.document.open();
  win.document.write(`<!DOCTYPE html><html lang="vi"><head><meta charset="UTF-8"/><title>${esc(title)}</title><style>${BASE_CSS}</style></head>
  <body>
    <div class="toolbar">
      <button class="ghost" onclick="window.close()">Đóng</button>
      <button onclick="window.print()">🖨️ In / Lưu PDF</button>
    </div>
    <div class="page ${pageClass}">${body}</div>
  </body></html>`);
  win.document.close();
}

/** Phiếu kết quả khám bệnh đầy đủ. */
export function printHospitalMedicalSlip(apt) {
  if (!apt) return;
  const exam = apt.exam || {};
  const v = exam.vitals || {};
  // Dữ liệu cũ (trước khi rút gọn quy trình) có thể còn danh sách xét nghiệm đã chỉ định
  const legacyTests = (Array.isArray(exam.test_results) && exam.test_results.length
    ? exam.test_results.map(t => (t.result ? `${t.name}: ${t.result}` : t.name))
    : apt.clinical_tests || []);
  const amount = Number(apt.payment_amount || 0).toLocaleString('vi-VN');
  const probs = Array.isArray(apt.ai_probabilities) ? apt.ai_probabilities : [];

  const body = `
  ${header(apt)}
  <div class="title">
    <h1>Phiếu kết quả khám bệnh</h1>
    <div class="meta">
      <span class="stt">SỐ THỨ TỰ: ${esc(apt.queue_code || 'STT')}</span>
      <span>MÃ PHIẾU: #${esc(apt.id || '')}</span>
      <span>${apt.payment_status === 'paid' ? `ĐÃ THU PHÍ ${amount}đ` : `CHƯA THANH TOÁN ${amount}đ`}</span>
    </div>
  </div>

  ${patientBlock(apt, exam)}

  <div class="sec">
    <div class="sec-t">II. Hỏi bệnh &amp; khám</div>
    <div><strong>Lý do khám:</strong> ${esc(exam.reason || apt.notes || '—')}</div>
    <div class="grid3">
      <div><strong>Thời gian mắc:</strong> ${esc(exam.symptom_duration || '—')}</div>
      <div><strong>Mức độ ngứa:</strong> ${esc(exam.itch_level || '—')}</div>
      <div><strong>Nhiệt độ:</strong> ${v.temperature ? `${esc(v.temperature)} °C` : '—'}</div>
    </div>
    ${exam.lesion_description ? `<div><strong>Ghi nhận khám da:</strong> ${esc(exam.lesion_description)}</div>` : ''}
    ${legacyTests.length ? `<div><strong>Xét nghiệm:</strong> ${esc(legacyTests.join('; '))}</div>` : ''}
  </div>

  <div class="sec">
    <div class="sec-t">III. Hình ảnh &amp; sàng lọc AI</div>
    ${apt.ai_disease_name ? `
      <div class="ai-row">
        ${apt.ai_image_url ? `<img src="${esc(apt.ai_image_url)}" alt="Ảnh tổn thương"/>` : ''}
        <div>
          <div><strong>Kết quả sàng lọc AI:</strong> ${esc(apt.ai_disease_name)}${apt.ai_confidence ? ` (độ tin cậy ${esc(apt.ai_confidence)}%)` : ''}</div>
          ${probs.length ? `<div class="muted">${probs.map(p => `${esc(p.label)}: ${esc(p.percent)}%`).join(' · ')}</div>` : ''}
          ${exam.image_notes ? `<div><strong>Nhận xét hình ảnh của bác sĩ:</strong> ${esc(exam.image_notes)}</div>` : ''}
          <div class="muted" style="font-size:12px">Kết quả AI chỉ mang tính tham khảo, chẩn đoán cuối cùng do bác sĩ quyết định.</div>
        </div>
      </div>` : `<div class="muted">Không có ảnh sàng lọc AI đính kèm.</div>${exam.image_notes ? `<div><strong>Nhận xét hình ảnh:</strong> ${esc(exam.image_notes)}</div>` : ''}`}
  </div>

  <div class="sec">
    <div class="sec-t">IV. Chẩn đoán của bác sĩ</div>
    <div class="dx">
      <div class="main">${esc(apt.doctor_pre_diagnosis || 'Chưa có chẩn đoán')}</div>
      <div><strong>Mức độ:</strong> ${esc(apt.severity_level || '—')}</div>
    </div>
    ${apt.ai_disease_name ? `<div class="muted">Đối chiếu AI: ${apt.review_status === 'corrected' ? 'Bác sĩ hiệu chỉnh kết quả AI' : 'Bác sĩ đồng thuận với kết quả AI'}</div>` : ''}
  </div>

  <div class="sec">
    <div class="sec-t">V. Điều trị &amp; lời dặn</div>
    ${prescriptionTable(exam, apt)}
    ${apt.doctor_advice ? `<div class="advice"><strong>Lời dặn của bác sĩ:</strong><br/>${nl2br(apt.doctor_advice)}</div>` : ''}
    ${followUp(exam)}
  </div>

  ${signature(apt)}
  <div class="muted" style="margin-top:10px;font-size:11.5px;text-align:center">
    Thời gian tiếp nhận: ${esc(fmtDateTime(apt.called_at) || '—')} · Hoàn tất: ${esc(fmtDateTime(apt.completed_at) || '—')} · Mang theo phiếu này khi tái khám.
  </div>`;

  openPrintWindow(`Phiếu kết quả khám #${apt.id || ''}`, body);
}

/** Đơn thuốc riêng (giao chủ nuôi / quầy thuốc). */
export function printPrescription(apt) {
  if (!apt) return;
  const exam = apt.exam || {};
  const body = `
  ${header(apt)}
  <div class="title">
    <h1>Đơn thuốc</h1>
    <div class="meta">
      <span class="stt">${esc(apt.queue_code || 'STT')}</span>
      <span>MÃ PHIẾU: #${esc(apt.id || '')}</span>
    </div>
  </div>
  ${patientBlock(apt, exam)}
  <div class="sec">
    <div class="sec-t">Chẩn đoán</div>
    <div><strong>${esc(apt.doctor_pre_diagnosis || '—')}</strong>${apt.severity_level ? ` — ${esc(apt.severity_level)}` : ''}</div>
  </div>
  <div class="sec">
    <div class="sec-t">Thuốc điều trị</div>
    ${prescriptionTable(exam, apt)}
  </div>
  ${apt.doctor_advice ? `<div class="advice"><strong>Lời dặn:</strong><br/>${nl2br(apt.doctor_advice)}</div>` : ''}
  ${followUp(exam)}
  <div class="muted" style="margin-top:6px;font-size:12px">Dùng thuốc đúng liều, đủ thời gian. Ngưng thuốc và liên hệ bác sĩ nếu bé nôn, bỏ ăn, mệt lả hoặc nổi mẩn bất thường.</div>
  ${signature(apt, 'Người nhận thuốc')}`;

  openPrintWindow(`Đơn thuốc #${apt.id || ''}`, body);
}

const BANK_NAMES = { OCB: 'Ngân hàng TMCP Phương Đông (OCB)', MB: 'Ngân hàng TMCP Quân đội (MB)' };
const money = (n) => `${Number(n || 0).toLocaleString('vi-VN')} VNĐ`;

/**
 * Biên lai thu viện phí khám bệnh (khổ A5).
 * Nhận cả lịch hẹn của khách (id, bank_info...) lẫn giao dịch ở trang quản trị (appointment_id...).
 */
export function printPaymentReceipt(apt) {
  if (!apt) return;
  const id = apt.id || apt.appointment_id || '';
  const paid = apt.payment_status === 'paid';
  const bank = apt.bank_info || {};
  const method = apt.payment_method || 'VietQR Online';
  const row = (label, value) => `<tr><td>${label}</td><td>${value}</td></tr>`;
  const body = `
  ${header(apt)}
  <div class="title">
    <h1>Biên lai thu viện phí</h1>
    <div class="meta">
      <span>SỐ BIÊN LAI: BL-${esc(id.replace(/^APT-/, ''))}</span>
      <span class="stt">${esc(apt.queue_code || 'STT')}</span>
    </div>
  </div>
  <table class="rc-table">
    ${row('Mã lịch hẹn', `<strong>#${esc(id)}</strong>`)}
    ${row('Chủ nuôi', `${esc(apt.owner_name || 'Khách hàng')}${apt.phone ? ` — ${esc(apt.phone)}` : ''}`)}
    ${row('Thú cưng', `${esc(apt.pet_name || '—')}${apt.pet_species ? ` (${esc(apt.pet_species)})` : ''}`)}
    ${row('Dịch vụ', esc(apt.service_title || 'Khám chuyên khoa Da liễu'))}
    ${row('Lịch khám', `${esc(apt.appointment_time || '')} · ${esc(formatDateVN(apt.appointment_date))}`)}
    ${apt.doctor_name ? row('Bác sĩ phụ trách', esc(apt.doctor_name)) : ''}
    ${row('Hình thức thanh toán', esc(method))}
    ${row('Nội dung chuyển khoản', esc(apt.payment_memo || `PAWDERM ${id}`))}
    ${bank.account_no ? row('Tài khoản nhận', `${esc(BANK_NAMES[bank.bank_id] || bank.bank_id || '')} — ${esc(bank.account_no)} (${esc(bank.account_name || '')})`) : ''}
    ${row('Thời điểm thanh toán', paid ? esc(fmtDateTime(apt.paid_at) || '—') : '—')}
  </table>
  <div class="rc-total">
    <span>Số tiền ${paid ? 'đã thu' : 'cần thanh toán'}</span>
    <strong>${money(apt.payment_amount)}</strong>
  </div>
  <div class="rc-status ${paid ? 'ok' : 'wait'}">${paid ? '✓ ĐÃ THANH TOÁN' : '⏳ CHƯA THANH TOÁN'}</div>
  <div class="muted" style="margin-top:10px;font-size:11.5px;text-align:center">
    Biên lai điện tử do hệ thống PawDerm AI tự động lập. Vui lòng xuất trình mã lịch hẹn / số thứ tự tại quầy tiếp đón.
    In lúc ${esc(fmtDateTime(new Date().toISOString()))}.
  </div>`;

  openPrintWindow(`Biên lai #${id}`, body, 'receipt');
}

