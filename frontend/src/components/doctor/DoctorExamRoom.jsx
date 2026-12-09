import React, { useEffect, useMemo, useState, useCallback } from 'react';
import {
  ArrowLeft, Save, Printer, CheckCircle2, ClipboardList, ImageIcon, Stethoscope, FileCheck2,
  Maximize2, ZoomIn, ZoomOut, Plus, Trash2, AlertTriangle, Phone, History, Play, X,
  ChevronLeft, ChevronRight, Sparkles, DoorOpen, FileText
} from 'lucide-react';
import { appointmentService } from '../../services/appointmentService';
import { printHospitalMedicalSlip, printPrescription } from '../../utils/printMedicalSlip';
import { formatDateVN } from '../../utils/formatDate';
import {
  DIAGNOSIS_OPTIONS, SEVERITY_LEVELS, ITCH_LEVELS, PRESCRIPTION_TEMPLATES, ADVICE_TEMPLATES,
  FOLLOW_UP_DAYS, STATUS_META, emptyExam, temperatureWarning, addDaysISO
} from '../../utils/examConstants';
import '../../styles/doctorExam.css';

/*
 * Quy trình khám sơ bộ 4 bước (khớp đặc tả UC08 & UC09):
 *   1. Hỏi bệnh & khám        -> thăm khám thực tế
 *   2. Hình ảnh & AI           -> phóng to ảnh tổn thương, đối chiếu kết quả AI
 *   3. Chẩn đoán & đơn thuốc   -> kết luận bệnh danh, lời dặn, kê đơn, hẹn tái khám
 *   4. Hoàn tất & in           -> lưu hoàn tất, in phiếu kết quả khám A4 / đơn thuốc
 */
const STEPS = [
  { key: 'intake', label: 'Hỏi bệnh và khám', icon: ClipboardList },
  { key: 'imaging', label: 'Hình ảnh và AI', icon: ImageIcon },
  { key: 'diagnosis', label: 'Chẩn đoán và đơn thuốc', icon: Stethoscope },
  { key: 'finish', label: 'Hoàn tất và in', icon: FileCheck2 }
];
const IMAGING_STEP = 1;
const DIAGNOSIS_STEP = 2;

const DURATION_CHIPS = ['Dưới 1 tuần', '1 - 2 tuần', '2 - 4 tuần', 'Trên 1 tháng', 'Tái phát nhiều lần'];
const OTHER = '__other__';

function fmtDateTime(iso) {
  if (!iso) return '';
  const d = new Date(iso);
  if (Number.isNaN(d.getTime())) return formatDateVN(iso);
  return d.toLocaleString('vi-VN', { hour: '2-digit', minute: '2-digit', day: '2-digit', month: '2-digit', year: 'numeric' });
}

function StatusBadge({ status }) {
  const meta = STATUS_META[status] || { label: status || '—', tone: 'slate' };
  return <span className={`dx-badge dx-tone-${meta.tone}`}>{meta.label}</span>;
}

function Field({ label, hint, children, warn }) {
  return (
    <label className="dx-field">
      <span className="dx-label">{label}{hint && <em className="dx-hint"> {hint}</em>}</span>
      {children}
      {warn && <span className="dx-warn"><AlertTriangle size={12} /> {warn}</span>}
    </label>
  );
}

/* ─────────────────────────────────────────────────────────────────────────
 * Trạng thái rỗng: chưa chọn bệnh nhân nào
 * ───────────────────────────────────────────────────────────────────────── */
function EmptyRoom({ onOpenAppointment, onBack }) {
  const [inRoom, setInRoom] = useState([]);
  useEffect(() => {
    appointmentService.getDoctorAppointments({ date: 'all', status: 'in_progress' })
      .then(res => setInRoom(res.appointments || []))
      .catch(() => setInRoom([]));
  }, []);
  return (
    <div className="dx-empty">
      <DoorOpen size={40} />
      <h3>Phòng khám đang trống</h3>
      <p>Gọi bệnh nhân từ Hàng đợi khám để bắt đầu một ca khám.</p>
      {inRoom.length > 0 && (
        <div className="dx-empty-list">
          <div className="dx-label">Bệnh nhân đang khám dở:</div>
          {inRoom.map(a => (
            <button key={a.id} type="button" className="dx-empty-item" onClick={() => onOpenAppointment(a.id)}>
              <strong>{a.queue_code}</strong> · {a.pet_name} ({a.pet_species}) · {a.owner_name}
              <ChevronRight size={14} />
            </button>
          ))}
        </div>
      )}
      <button type="button" className="dx-btn dx-btn-primary" onClick={onBack}>
        <ArrowLeft size={15} /> Về hàng đợi khám
      </button>
    </div>
  );
}

export default function DoctorExamRoom({ appointmentId, currentUser, onBack, onOpenAppointment, onChanged }) {
  const [loading, setLoading] = useState(false);
  const [error, setError] = useState('');
  const [detail, setDetail] = useState(null);
  const [step, setStep] = useState(0);
  const [exam, setExam] = useState(emptyExam());
  const [diagnosisChoice, setDiagnosisChoice] = useState('');
  const [diagnosisOther, setDiagnosisOther] = useState('');
  const [severity, setSeverity] = useState('');
  const [advice, setAdvice] = useState('');
  const [dirty, setDirty] = useState(false);
  const [saving, setSaving] = useState(false);
  const [toast, setToast] = useState('');
  const [imageIdx, setImageIdx] = useState(0);
  const [zoom, setZoom] = useState(null); // { url, scale }

  const apt = detail?.appointment;
  const aiHistory = useMemo(() => {
    const list = (detail?.ai_history || []).filter(r => r.image_url);
    // Ảnh đính kèm phiếu hẹn luôn đứng đầu
    if (apt?.ai_image_url && !list.some(r => r.image_url === apt.ai_image_url)) {
      list.unshift({
        id: apt.ai_diagnosis_id || 'attached',
        image_url: apt.ai_image_url,
        disease_name_vi: apt.ai_disease_name,
        confidence: apt.ai_confidence,
        probabilities: apt.ai_probabilities,
        created_at: apt.ai_scanned_at || apt.created_at
      });
    }
    return list;
  }, [detail, apt]);

  const loadDetail = useCallback(async () => {
    if (!appointmentId) return;
    setLoading(true);
    setError('');
    try {
      const res = await appointmentService.getDoctorAppointmentDetail(appointmentId);
      const a = res.appointment || {};
      const base = emptyExam();
      const saved = a.exam || {};
      const petWeight = parseFloat(String(res.pet_profile?.weight || '').replace(',', '.'));
      const next = {
        ...base,
        ...saved,
        vitals: { ...base.vitals, ...(saved.vitals || {}) },
        prescriptions: saved.prescriptions || []
      };
      if (!next.reason && a.notes) next.reason = a.notes;
      if (!next.vitals.weight && !Number.isNaN(petWeight)) next.vitals.weight = String(petWeight);
      setExam(next);

      const dx = a.doctor_pre_diagnosis || a.ai_disease_name || '';
      if (!dx || DIAGNOSIS_OPTIONS.includes(dx)) {
        setDiagnosisChoice(dx);
        setDiagnosisOther('');
      } else {
        setDiagnosisChoice(OTHER);
        setDiagnosisOther(dx);
      }
      setSeverity(SEVERITY_LEVELS.includes(a.severity_level) ? a.severity_level : (a.doctor_pre_diagnosis ? a.severity_level || '' : ''));
      setAdvice(a.doctor_advice || '');
      setDetail(res);
      setImageIdx(0);
      setDirty(false);
      setStep(a.status === 'completed' || a.status === 'confirmed' ? STEPS.length - 1 : 0);
    } catch (e) {
      setError(e.message || 'Không thể tải hồ sơ ca khám');
    } finally {
      setLoading(false);
    }
  }, [appointmentId]);

  useEffect(() => { loadDetail(); }, [loadDetail]);

  // Cảnh báo khi rời trang mà chưa lưu
  useEffect(() => {
    const handler = (e) => { if (dirty) { e.preventDefault(); e.returnValue = ''; } };
    window.addEventListener('beforeunload', handler);
    return () => window.removeEventListener('beforeunload', handler);
  }, [dirty]);

  useEffect(() => {
    if (!toast) return undefined;
    const t = setTimeout(() => setToast(''), 3200);
    return () => clearTimeout(t);
  }, [toast]);

  if (!appointmentId) {
    return <EmptyRoom onOpenAppointment={onOpenAppointment} onBack={onBack} />;
  }
  if (loading && !detail) {
    return <div className="dx-empty"><div className="donut-spinner mx-auto" /><p>Đang mở hồ sơ ca khám...</p></div>;
  }
  if (error) {
    return (
      <div className="dx-empty">
        <AlertTriangle size={36} />
        <h3>{error}</h3>
        <button type="button" className="dx-btn" onClick={onBack}><ArrowLeft size={15} /> Về hàng đợi</button>
      </div>
    );
  }
  if (!apt) return null;

  const pet = detail.pet_profile || {};
  const visits = detail.visit_history || [];
  const isDone = apt.status === 'completed' || apt.status === 'confirmed';
  const diagnosis = diagnosisChoice === OTHER ? diagnosisOther.trim() : diagnosisChoice;
  const aiName = apt.ai_disease_name || '';
  const aiAgreement = !aiName || !diagnosis ? null : diagnosis === aiName ? 'agreed' : 'corrected';
  const tempWarn = temperatureWarning(exam.vitals.temperature, apt.pet_species);

  /* ── cập nhật form ─────────────────────────────────────────────────── */
  const patch = (changes) => { setExam(prev => ({ ...prev, ...changes })); setDirty(true); };
  const patchVitals = (changes) => { setExam(prev => ({ ...prev, vitals: { ...prev.vitals, ...changes } })); setDirty(true); };
  const updateRx = (idx, changes) => {
    setExam(prev => ({ ...prev, prescriptions: prev.prescriptions.map((p, i) => (i === idx ? { ...p, ...changes } : p)) }));
    setDirty(true);
  };
  const addRx = (rows) => {
    setExam(prev => ({ ...prev, prescriptions: [...prev.prescriptions, ...rows] }));
    setDirty(true);
  };
  const removeRx = (idx) => {
    setExam(prev => ({ ...prev, prescriptions: prev.prescriptions.filter((_, i) => i !== idx) }));
    setDirty(true);
  };

  /* ── bản xem trước để in (dùng dữ liệu đang nhập) ─────────────────── */
  const previewApt = {
    ...apt,
    doctor_name: apt.doctor_name || currentUser?.full_name,
    doctor_pre_diagnosis: diagnosis,
    severity_level: severity,
    doctor_advice: advice,
    review_status: aiAgreement || apt.review_status,
    exam
  };

  const checklist = [
    { ok: Boolean(exam.reason?.trim()), label: 'Lý do khám / triệu chứng chính', step: 0 },
    { ok: Boolean(exam.vitals.weight), label: 'Cân nặng (để tính liều thuốc)', step: 0 },
    { ok: Boolean(diagnosis), label: 'Chẩn đoán của bác sĩ', step: DIAGNOSIS_STEP, required: true },
    { ok: Boolean(severity), label: 'Mức độ bệnh', step: DIAGNOSIS_STEP, required: true },
    { ok: exam.prescriptions.some(p => p.drug?.trim()) || Boolean(advice.trim()), label: 'Đơn thuốc hoặc lời dặn', step: DIAGNOSIS_STEP }
  ];

  const save = async (finalize) => {
    if (finalize) {
      const missingRequired = checklist.filter(c => c.required && !c.ok);
      if (missingRequired.length) {
        alert(`Chưa thể hoàn tất. Còn thiếu: ${missingRequired.map(c => c.label).join(', ')}.`);
        setStep(missingRequired[0].step);
        return;
      }
      const missing = checklist.filter(c => !c.ok);
      const msg = missing.length
        ? `Hồ sơ còn thiếu: ${missing.map(c => c.label).join('; ')}.\n\nVẫn hoàn tất ca khám cho bé "${apt.pet_name}"?`
        : `Hoàn tất ca khám cho bé "${apt.pet_name}" và gửi kết quả cho chủ nuôi?`;
      if (!window.confirm(msg)) return;
    }
    setSaving(true);
    try {
      const cleanExam = {
        ...exam,
        prescriptions: exam.prescriptions.filter(p => p.drug?.trim())
      };
      const res = await appointmentService.saveExam(apt.id, {
        doctor_id: currentUser?.id,
        doctor_name: currentUser?.full_name || apt.doctor_name,
        doctor_pre_diagnosis: diagnosis,
        severity_level: severity,
        doctor_advice: advice,
        exam: cleanExam,
        finalize: Boolean(finalize) && !isDone
      });
      setDetail(prev => ({ ...prev, appointment: { ...prev.appointment, ...res.appointment } }));
      setExam(cleanExam);
      setDirty(false);
      setToast(finalize && !isDone ? 'Đã hoàn tất ca khám. Kết quả đã gửi tới chủ nuôi.' : 'Đã lưu hồ sơ khám.');
      if (finalize) setStep(STEPS.length - 1);
      if (onChanged) onChanged();
    } catch (e) {
      alert('Lỗi: ' + e.message);
    } finally {
      setSaving(false);
    }
  };

  const callIn = async () => {
    try {
      await appointmentService.callPatient(apt.id);
      setDetail(prev => ({ ...prev, appointment: { ...prev.appointment, status: 'in_progress', called_at: new Date().toISOString() } }));
      setToast(`Đã mời ${apt.queue_code} - bé ${apt.pet_name} vào phòng khám.`);
      if (onChanged) onChanged();
    } catch (e) {
      alert('Lỗi: ' + e.message);
    }
  };

  const leave = () => {
    if (dirty && !window.confirm('Hồ sơ khám có thay đổi chưa lưu. Rời phòng khám?')) return;
    onBack();
  };

  const currentImage = aiHistory[imageIdx];

  /* ── nội dung từng bước ───────────────────────────────────────────── */
  const renderStep = () => {
    switch (STEPS[step].key) {
      case 'intake':
        return (
          <>
            {apt.notes && (
              <div className="dx-quote">
                <div><strong>Chủ nuôi mô tả khi đặt lịch:</strong> “{apt.notes}”</div>
                {exam.reason !== apt.notes && (
                  <button type="button" className="dx-link" onClick={() => patch({ reason: apt.notes })}>Chép vào lý do khám</button>
                )}
              </div>
            )}
            <Field label="Lý do khám / triệu chứng chính *">
              <textarea rows={3} value={exam.reason} onChange={e => patch({ reason: e.target.value })}
                placeholder="VD: Rụng lông mảng tròn vùng lưng, gãi nhiều, có vảy..." />
            </Field>
            <div className="dx-grid2">
              <Field label="Thời gian xuất hiện triệu chứng">
                <input value={exam.symptom_duration} onChange={e => patch({ symptom_duration: e.target.value })} placeholder="VD: khoảng 2 tuần" />
                <div className="dx-chips sm">
                  {DURATION_CHIPS.map(c => (
                    <button key={c} type="button" className={`dx-chip ${exam.symptom_duration === c ? 'on' : ''}`} onClick={() => patch({ symptom_duration: c })}>{c}</button>
                  ))}
                </div>
              </Field>
              <Field label="Mức độ ngứa">
                <div className="dx-segment">
                  {ITCH_LEVELS.map(l => (
                    <button key={l} type="button" className={exam.itch_level === l ? 'on' : ''} onClick={() => patch({ itch_level: l })}>{l}</button>
                  ))}
                </div>
              </Field>
            </div>
            <div className="dx-grid2">
              <Field label="Cân nặng (kg)" hint="(dùng để tính liều thuốc)">
                <input inputMode="decimal" value={exam.vitals.weight} onChange={e => patchVitals({ weight: e.target.value })} placeholder="VD: 6.5" />
              </Field>
              <Field label="Nhiệt độ (°C)" warn={tempWarn}>
                <input inputMode="decimal" value={exam.vitals.temperature} onChange={e => patchVitals({ temperature: e.target.value })} placeholder="38.5" />
              </Field>
            </div>
            <Field label="Ghi nhận khám da" hint="(vị trí, dạng tổn thương, mức độ lan rộng)">
              <textarea rows={3} value={exam.lesion_description} onChange={e => patch({ lesion_description: e.target.value })}
                placeholder="VD: Mảng rụng lông tròn ~3cm vùng lưng, bờ đỏ, có vảy trắng..." />
            </Field>
          </>
        );

      case 'imaging':
        return aiHistory.length === 0 ? (
          <div className="dx-quote">Chủ nuôi chưa chụp ảnh qua tính năng chẩn đoán AI cho bé này. Bác sĩ chẩn đoán dựa trên khám thực tế ở bước 1.</div>
        ) : (
          <>
            <div className="dx-imaging">
              <div className="dx-viewer">
                <img src={currentImage.image_url} alt="Ảnh tổn thương da" onClick={() => setZoom({ url: currentImage.image_url, scale: 1 })} />
                <button type="button" className="dx-viewer-zoom" onClick={() => setZoom({ url: currentImage.image_url, scale: 1 })}>
                  <Maximize2 size={13} /> Phóng to
                </button>
                <div className="dx-viewer-cap">
                  {imageIdx === 0 && apt.ai_image_url === currentImage.image_url ? 'Ảnh đính kèm phiếu hẹn · ' : ''}
                  Chụp lúc {fmtDateTime(currentImage.created_at) || '—'}
                </div>
              </div>
              <div className="dx-ai-panel">
                <div className="dx-ai-head"><Sparkles size={14} /> Kết quả AI của ảnh này</div>
                <div className="dx-ai-name">{currentImage.disease_name_vi || '—'}</div>
                {currentImage.confidence ? <div className="dx-muted">Độ tin cậy {Number(currentImage.confidence).toFixed(1)}%</div> : null}
                <div className="dx-probs">
                  {(currentImage.probabilities || []).map(p => (
                    <div key={p.label} className="dx-prob">
                      <span>{p.label}</span>
                      <div className="dx-bar"><i style={{ width: `${Math.min(100, Number(p.percent) || 0)}%` }} /></div>
                      <b>{Number(p.percent || 0).toFixed(1)}%</b>
                    </div>
                  ))}
                </div>
                <p className="dx-muted sm">AI chỉ hỗ trợ sàng lọc. Bác sĩ đối chiếu với khám thực tế để kết luận.</p>
              </div>
            </div>
            {aiHistory.length > 1 && (
              <>
                <div className="dx-section-t">Các lần chụp trước ({aiHistory.length} ảnh)</div>
                <div className="dx-thumbs">
                  {aiHistory.map((r, i) => (
                    <button key={`${r.id}-${i}`} type="button" className={`dx-thumb ${i === imageIdx ? 'on' : ''}`} onClick={() => setImageIdx(i)}>
                      <img src={r.image_url} alt="" />
                      <span>{formatDateVN(String(r.created_at || '').slice(0, 10))}</span>
                      <em>{r.disease_name_vi}</em>
                    </button>
                  ))}
                </div>
              </>
            )}
          </>
        );

      case 'diagnosis': {
        const template = PRESCRIPTION_TEMPLATES[diagnosis];
        return (
          <>
            <Field label="Chẩn đoán xác định *">
              <div className="dx-dx-options">
                {DIAGNOSIS_OPTIONS.map(d => (
                  <button key={d} type="button" className={`dx-dx-opt ${diagnosisChoice === d ? 'on' : ''}`}
                    onClick={() => { setDiagnosisChoice(d); setDirty(true); }}>
                    {d}{d === aiName && <span className="dx-ai-tag">AI</span>}
                  </button>
                ))}
                <button type="button" className={`dx-dx-opt ${diagnosisChoice === OTHER ? 'on' : ''}`} onClick={() => { setDiagnosisChoice(OTHER); setDirty(true); }}>
                  Bệnh khác...
                </button>
              </div>
              {diagnosisChoice === OTHER && (
                <input value={diagnosisOther} onChange={e => { setDiagnosisOther(e.target.value); setDirty(true); }} placeholder="Nhập tên bệnh (VD: Viêm da dị ứng thức ăn)" />
              )}
            </Field>

            {aiName && (
              <div className={`dx-compare ${aiAgreement || ''}`}>
                <div><span className="dx-muted">AI sàng lọc:</span> <strong>{aiName}</strong>{apt.ai_confidence ? ` (${apt.ai_confidence}%)` : ''}</div>
                <div><span className="dx-muted">Bác sĩ chẩn đoán:</span> <strong>{diagnosis || '—'}</strong></div>
                {aiAgreement && (
                  <div className="dx-compare-tag">
                    {aiAgreement === 'agreed' ? '✓ Đồng thuận với AI' : '✎ Bác sĩ hiệu chỉnh kết quả AI — ca này sẽ được đưa vào dữ liệu huấn luyện lại'}
                  </div>
                )}
              </div>
            )}

            <Field label="Mức độ bệnh *">
              <div className="dx-severity">
                {SEVERITY_LEVELS.map((s, i) => (
                  <button key={s} type="button" className={`dx-sev dx-sev-${i} ${severity === s ? 'on' : ''}`} onClick={() => { setSeverity(s); setDirty(true); }}>
                    <strong>{s.split(' - ')[0]}</strong><span>{s.split(' - ')[1]}</span>
                  </button>
                ))}
              </div>
            </Field>

            <div className="dx-row-between" style={{ marginTop: 18 }}>
              <div className="dx-section-t" style={{ margin: 0 }}>Đơn thuốc</div>
              <div className="dx-inline">
                {template && (
                  <button type="button" className="dx-btn" onClick={() => addRx(template.map(r => ({ ...r })))}>
                    <Sparkles size={14} /> Dùng đơn mẫu “{diagnosis}”
                  </button>
                )}
                <button type="button" className="dx-btn" onClick={() => addRx([{ drug: '', dosage: '', usage: '', days: '', quantity: '' }])}>
                  <Plus size={14} /> Thêm thuốc
                </button>
              </div>
            </div>
            {exam.prescriptions.length === 0 ? (
              <p className="dx-muted">Chưa kê thuốc. {template ? 'Có thể dùng đơn mẫu rồi chỉnh liều theo cân nặng.' : 'Chọn chẩn đoán để dùng đơn mẫu.'}</p>
            ) : (
              <table className="dx-table rx">
                <thead><tr><th>#</th><th>Tên thuốc</th><th>Liều</th><th>Cách dùng</th><th style={{ width: 74 }}>Số ngày</th><th style={{ width: 86 }}>Số lượng</th><th style={{ width: 36 }} /></tr></thead>
                <tbody>
                  {exam.prescriptions.map((p, i) => (
                    <tr key={i}>
                      <td>{i + 1}</td>
                      <td><input value={p.drug} onChange={e => updateRx(i, { drug: e.target.value })} placeholder="Tên thuốc, hàm lượng" /></td>
                      <td><input value={p.dosage} onChange={e => updateRx(i, { dosage: e.target.value })} /></td>
                      <td><input value={p.usage} onChange={e => updateRx(i, { usage: e.target.value })} /></td>
                      <td><input value={p.days} onChange={e => updateRx(i, { days: e.target.value })} /></td>
                      <td><input value={p.quantity} onChange={e => updateRx(i, { quantity: e.target.value })} /></td>
                      <td><button type="button" className="dx-icon-btn" onClick={() => removeRx(i)} title="Xóa thuốc"><Trash2 size={14} /></button></td>
                    </tr>
                  ))}
                </tbody>
              </table>
            )}
            {exam.prescriptions.length > 0 && exam.vitals.weight && (
              <p className="dx-muted sm">Cân nặng hiện tại: <strong>{exam.vitals.weight} kg</strong> — kiểm tra lại liều theo mg/kg trước khi in đơn.</p>
            )}

            <Field label="Lời dặn cho chủ nuôi">
              <textarea rows={3} value={advice} onChange={e => { setAdvice(e.target.value); setDirty(true); }} />
              {ADVICE_TEMPLATES[diagnosis] && (
                <button type="button" className="dx-link" onClick={() => { setAdvice(ADVICE_TEMPLATES[diagnosis]); setDirty(true); }}>
                  Dùng lời dặn mẫu cho “{diagnosis}”
                </button>
              )}
            </Field>

            <Field label="Hẹn tái khám">
              <input type="date" value={exam.follow_up_date} min={addDaysISO(0)} onChange={e => patch({ follow_up_date: e.target.value })} style={{ maxWidth: 240 }} />
              <div className="dx-chips sm">
                {[7, 14, 30].map(d => (
                  <button key={d} type="button" className="dx-chip" onClick={() => patch({ follow_up_date: addDaysISO(d) })}>+{d} ngày</button>
                ))}
                {FOLLOW_UP_DAYS[diagnosis] > 0 && (
                  <button type="button" className="dx-chip" onClick={() => patch({ follow_up_date: addDaysISO(FOLLOW_UP_DAYS[diagnosis]) })}>Theo phác đồ ({FOLLOW_UP_DAYS[diagnosis]} ngày)</button>
                )}
                <button type="button" className="dx-chip" onClick={() => patch({ follow_up_date: '' })}>Không hẹn</button>
              </div>
            </Field>
          </>
        );
      }

      case 'finish':
      default:
        return (
          <>
            {isDone && (
              <div className="dx-done">
                <CheckCircle2 size={18} />
                <div>
                  <strong>Ca khám đã hoàn tất</strong> lúc {fmtDateTime(apt.completed_at || apt.confirmed_at) || '—'}. Kết quả đã gửi về mục Lịch hẹn và kết quả khám của chủ nuôi.
                  <div className="dx-muted sm">Có thể sửa các bước trước và bấm “Lưu cập nhật” nếu cần điều chỉnh bệnh án.</div>
                </div>
              </div>
            )}
            <div className="dx-section-t">Kiểm tra hồ sơ</div>
            <ul className="dx-checklist">
              {checklist.map(c => (
                <li key={c.label} className={c.ok ? 'ok' : c.required ? 'req' : ''}>
                  {c.ok ? <CheckCircle2 size={15} /> : <AlertTriangle size={15} />}
                  <span>{c.label}{c.required && !c.ok ? ' (bắt buộc)' : ''}</span>
                  {!c.ok && <button type="button" className="dx-link" onClick={() => setStep(c.step)}>Bổ sung</button>}
                </li>
              ))}
            </ul>

            <div className="dx-section-t">Tóm tắt</div>
            <div className="dx-summary">
              <div><span>Chẩn đoán</span><strong>{diagnosis || '—'}</strong></div>
              <div><span>Mức độ</span><strong>{severity || '—'}</strong></div>
              <div><span>Đơn thuốc</span><strong>{exam.prescriptions.filter(p => p.drug?.trim()).map(p => p.drug).join(', ') || 'Không kê đơn'}</strong></div>
              <div><span>Tái khám</span><strong>{exam.follow_up_date ? formatDateVN(exam.follow_up_date) : 'Không hẹn'}</strong></div>
            </div>

            <div className="dx-finish-actions">
              {!isDone ? (
                <button type="button" className="dx-btn dx-btn-primary lg" disabled={saving} onClick={() => save(true)}>
                  <CheckCircle2 size={16} /> {saving ? 'Đang lưu...' : 'Hoàn tất ca khám'}
                </button>
              ) : (
                <button type="button" className="dx-btn dx-btn-primary lg" disabled={saving || !dirty} onClick={() => save(false)}>
                  <Save size={16} /> {saving ? 'Đang lưu...' : 'Lưu cập nhật bệnh án'}
                </button>
              )}
              <button type="button" className="dx-btn lg" disabled={!diagnosis} onClick={() => printHospitalMedicalSlip(previewApt)}>
                <Printer size={16} /> In phiếu kết quả khám
              </button>
              <button type="button" className="dx-btn lg" disabled={!exam.prescriptions.some(p => p.drug?.trim())} onClick={() => printPrescription(previewApt)}>
                <FileText size={16} /> In đơn thuốc
              </button>
            </div>
            {isDone && (
              <button type="button" className="dx-btn dx-back-queue" onClick={onBack}>
                <ArrowLeft size={15} /> Về hàng đợi gọi bệnh nhân tiếp theo
              </button>
            )}
          </>
        );
    }
  };

  return (
    <div className="dx-room">
      {/* THANH TIÊU ĐỀ CA KHÁM */}
      <div className="dx-topbar">
        <button type="button" className="dx-btn" onClick={leave}><ArrowLeft size={15} /> Hàng đợi</button>
        <div className="dx-top-title">
          <span className="dx-stt">{apt.queue_code}</span>
          <div>
            <h2>{apt.pet_name} <small>({apt.pet_species})</small></h2>
            <div className="dx-muted sm">
              #{apt.id} · {formatDateVN(apt.appointment_date)} · {apt.appointment_time} · {apt.service_title}
            </div>
          </div>
          <StatusBadge status={apt.status} />
          {dirty && <span className="dx-unsaved">● Chưa lưu</span>}
        </div>
        <div className="dx-inline">
          {apt.status === 'pending' || apt.status === 'no_show' ? (
            <button type="button" className="dx-btn dx-btn-orange" onClick={callIn}><Play size={15} /> Mời vào phòng khám</button>
          ) : null}
          <button type="button" className="dx-btn" disabled={saving || !dirty} onClick={() => save(false)}>
            <Save size={15} /> Lưu nháp
          </button>
        </div>
      </div>

      <div className="dx-layout">
        {/* CỘT TRÁI: HỒ SƠ BỆNH NHÂN */}
        <aside className="dx-patient">
          <div className="dx-card">
            <div className="dx-pet-head">
              <span className="dx-pet-ava">{String(apt.pet_species || '').includes('Mèo') ? '🐱' : '🐶'}</span>
              <div>
                <strong>{apt.pet_name}</strong>
                <div className="dx-muted sm">{pet.breed || apt.pet_species}</div>
              </div>
            </div>
            <dl className="dx-dl">
              <dt>Tuổi</dt><dd>{pet.age || '—'}</dd>
              <dt>Cân nặng</dt><dd>{exam.vitals.weight ? `${exam.vitals.weight} kg` : pet.weight || '—'}</dd>
              <dt>Chủ nuôi</dt><dd>{apt.owner_name}</dd>
              <dt>Điện thoại</dt><dd><a href={`tel:${apt.phone}`}><Phone size={11} /> {apt.phone}</a></dd>
              <dt>Thanh toán</dt><dd>{apt.payment_status === 'paid' ? `Đã thu ${Number(apt.payment_amount || 0).toLocaleString('vi-VN')}đ` : 'Chưa thanh toán'}</dd>
              <dt>Gọi vào</dt><dd>{fmtDateTime(apt.called_at) || '—'}</dd>
            </dl>
            {pet.notes && <div className="dx-note"><strong>Ghi chú hồ sơ:</strong> {pet.notes}</div>}
          </div>

          {apt.ai_image_url && (
            <button type="button" className="dx-card dx-ai-mini" onClick={() => setStep(IMAGING_STEP)}>
              <img src={apt.ai_image_url} alt="" />
              <div>
                <div className="dx-muted sm"><Sparkles size={11} /> AI sàng lọc</div>
                <strong>{apt.ai_disease_name}</strong>
                {apt.ai_confidence ? <div className="dx-muted sm">{apt.ai_confidence}% tin cậy</div> : null}
              </div>
            </button>
          )}

          <div className="dx-card">
            <div className="dx-card-t"><History size={14} /> Tiền sử khám tại viện ({visits.length})</div>
            {visits.length === 0 ? (
              <p className="dx-muted sm">Lần khám đầu tiên.</p>
            ) : (
              <ul className="dx-visits">
                {visits.slice(0, 5).map(v => (
                  <li key={v.id}>
                    <div className="dx-muted sm">{formatDateVN(v.appointment_date)} · {v.doctor_name}</div>
                    <strong>{v.doctor_pre_diagnosis}</strong>
                    {(v.exam?.prescriptions || []).length > 0 && (
                      <div className="dx-muted sm">Thuốc: {v.exam.prescriptions.map(p => p.drug).join(', ')}</div>
                    )}
                  </li>
                ))}
              </ul>
            )}
          </div>
        </aside>

        {/* CỘT PHẢI: QUY TRÌNH KHÁM */}
        <section className="dx-main">
          <nav className="dx-steps">
            {STEPS.map((s, i) => {
              const Icon = s.icon;
              return (
                <button key={s.key} type="button" className={`dx-step ${i === step ? 'on' : ''} ${i < step ? 'past' : ''}`} onClick={() => setStep(i)}>
                  <span className="dx-step-n">{i + 1}</span>
                  <Icon size={15} />
                  <span className="dx-step-l">{s.label}</span>
                </button>
              );
            })}
          </nav>

          <div className="dx-card dx-body">
            <h3 className="dx-step-title">Bước {step + 1}. {STEPS[step].label}</h3>
            {renderStep()}
          </div>

          <div className="dx-nav">
            <button type="button" className="dx-btn" disabled={step === 0} onClick={() => setStep(s => s - 1)}>
              <ChevronLeft size={15} /> Bước trước
            </button>
            {step < STEPS.length - 1 && (
              <button type="button" className="dx-btn dx-btn-primary" onClick={() => setStep(s => s + 1)}>
                Bước tiếp: {STEPS[step + 1].label} <ChevronRight size={15} />
              </button>
            )}
          </div>
        </section>
      </div>

      {toast && <div className="dx-toast"><CheckCircle2 size={15} /> {toast}</div>}

      {zoom && (
        <div className="dx-zoom" onClick={() => setZoom(null)}>
          <div className="dx-zoom-tools" onClick={e => e.stopPropagation()}>
            <button type="button" onClick={() => setZoom(z => ({ ...z, scale: Math.max(0.5, z.scale - 0.25) }))}><ZoomOut size={16} /></button>
            <span>{Math.round(zoom.scale * 100)}%</span>
            <button type="button" onClick={() => setZoom(z => ({ ...z, scale: Math.min(4, z.scale + 0.25) }))}><ZoomIn size={16} /></button>
            <button type="button" onClick={() => setZoom(null)}><X size={16} /></button>
          </div>
          <div className="dx-zoom-stage" onClick={e => e.stopPropagation()}>
            <img src={zoom.url} alt="Ảnh tổn thương phóng to" style={{ transform: `scale(${zoom.scale})` }} />
          </div>
        </div>
      )}
    </div>
  );
}
