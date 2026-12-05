import React, { useEffect, useMemo, useState } from 'react';
import { ChevronLeft, ChevronRight, Eye, Search, Info } from 'lucide-react';
import CaseDetailModal, { ReviewBadge, parseList } from './CaseDetailModal';
import { appointmentService } from '../../services/appointmentService';
import '../../styles/profileHistory.css';

const PAGE_SIZE_OPTIONS = [5, 10, 20];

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

const petNameOf = (r) => r.pets?.name || r.pet_name || 'Bé cưng';
const petKeyOf = (r) => String(r.pet_id || '') || `name:${petNameOf(r)}`;

const fmtDateTime = (iso) => {
  if (!iso) return { date: 'Gần đây', time: '' };
  const d = new Date(iso);
  return {
    date: d.toLocaleDateString('vi-VN'),
    time: d.toLocaleTimeString('vi-VN', { hour: '2-digit', minute: '2-digit' })
  };
};

/**
 * Lịch sử quét AI của khách hàng: lọc theo thú cưng / trạng thái bác sĩ,
 * xem chi tiết từng lần quét, so sánh các lần chụp của cùng bé,
 * đặt lịch khám từ một lần quét và mở kết quả khám tại viện tương ứng.
 */
export default function AiHistoryTab({
  currentUser,
  historyRecords = [],
  loadHistory,
  onBookFromRecord,
  onViewExamResult
}) {
  const [page, setPage] = useState(1);
  const [pageSize, setPageSize] = useState(5);
  const [keyword, setKeyword] = useState('');
  const [petFilter, setPetFilter] = useState('all');
  const [statusFilter, setStatusFilter] = useState('all');
  const [selectedRecord, setSelectedRecord] = useState(null);
  const [appointments, setAppointments] = useState([]);

  // Lịch khám tại viện của khách: để biết lần quét nào đã được đính kèm khi đặt lịch / đã có kết quả khám
  useEffect(() => {
    if (!currentUser?.id) return;
    appointmentService.getMyAppointments(currentUser.id)
      .then((data) => setAppointments(data || []))
      .catch(() => setAppointments([]));
  }, [currentUser, historyRecords]);

  // Lịch khám gắn với một lần quét (ưu tiên ca đã có kết quả, sau đó ca mới nhất chưa hủy)
  const linkedAppointmentOf = useMemo(() => {
    const map = {};
    appointments
      .filter((a) => a.ai_diagnosis_id && a.status !== 'cancelled')
      .sort((a, b) => String(b.created_at || '').localeCompare(String(a.created_at || '')))
      .forEach((a) => {
        const prev = map[a.ai_diagnosis_id];
        const done = (x) => (x.status === 'completed' || x.status === 'confirmed') && x.doctor_pre_diagnosis;
        if (!prev || (!done(prev) && done(a))) map[a.ai_diagnosis_id] = a;
      });
    return (rec) => (rec?.id ? map[rec.id] : undefined);
  }, [appointments]);

  const statusOf = (r) => {
    const apt = linkedAppointmentOf(r);
    if (apt && (apt.status === 'completed' || apt.status === 'confirmed') && apt.doctor_pre_diagnosis) return 'examined';
    if (r.review_status === 'agreed' || r.review_status === 'corrected') return r.review_status;
    return 'unreviewed';
  };

  // Danh sách thú cưng có trong lịch sử quét
  const petOptions = useMemo(() => {
    const m = new Map();
    historyRecords.forEach((r) => {
      const k = petKeyOf(r);
      const cur = m.get(k) || { key: k, name: petNameOf(r), count: 0 };
      cur.count += 1;
      m.set(k, cur);
    });
    return [...m.values()].sort((a, b) => b.count - a.count);
  }, [historyRecords]);

  const filtered = useMemo(() => {
    const kw = keyword.trim().toLowerCase();
    return historyRecords.filter((r) => {
      if (petFilter !== 'all' && petKeyOf(r) !== petFilter) return false;
      if (statusFilter !== 'all' && statusOf(r) !== statusFilter) return false;
      if (!kw) return true;
      const hay = `${petNameOf(r)} ${r.disease_name_vi || ''} ${r.disease_name_en || ''}`.toLowerCase();
      return hay.includes(kw);
    });
  }, [historyRecords, keyword, petFilter, statusFilter, linkedAppointmentOf]);

  const totalPages = Math.max(1, Math.ceil(filtered.length / pageSize));
  useEffect(() => setPage(1), [keyword, petFilter, statusFilter, pageSize]);
  useEffect(() => {
    if (page > totalPages) setPage(totalPages);
  }, [page, totalPages]);
  const start = (page - 1) * pageSize;
  const pageRecords = filtered.slice(start, start + pageSize);

  // Các lần chụp của cùng bé với ca đang xem (cũ -> mới) để so sánh diễn tiến
  const petRecords = useMemo(() => {
    if (!selectedRecord) return [];
    const k = petKeyOf(selectedRecord);
    return historyRecords
      .filter((r) => petKeyOf(r) === k)
      .sort((a, b) => String(a.created_at || '').localeCompare(String(b.created_at || '')));
  }, [selectedRecord, historyRecords]);

  const bookFromRecord = (rec) => {
    if (!onBookFromRecord) return;
    const conf = Number(rec.confidence || 0);
    setSelectedRecord(null);
    onBookFromRecord({
      pet: { id: rec.pet_id || '', name: petNameOf(rec), species: rec.pets?.species || rec.species || '' },
      diseaseName: rec.disease_name_vi,
      ai_diagnosis_id: rec.id || '',
      ai_disease_name: rec.disease_name_vi,
      ai_confidence: conf,
      ai_image_url: rec.image_url || '',
      ai_probabilities: parseList(rec.probabilities),
      ai_severity: rec.severity || rec.severity_level || '',
      notes: `Kết quả quét AI ngày ${fmtDateTime(rec.created_at).date}: ${rec.disease_name_vi} (độ tin cậy ${conf.toFixed(1)}%). Nhờ bác sĩ kiểm tra trực tiếp.`
    });
  };

  return (
    <div className="history-section card">
      <div className="card-header flex-between flex-wrap gap-3 hst-tb-block-1">
        <div>
          <h2 className="hst-tb-text-1">🔬 Lịch sử quét AI</h2>
          <p className="card-subtitle hst-tb-block-2">
            Các lần chụp ảnh da để AI sàng lọc. Bấm vào một dòng để xem chi tiết, so sánh các lần chụp của bé hoặc đặt lịch khám.
          </p>
        </div>
      </div>

      <div className="ai-history-panel animate-fadeIn">
        <div className="ai-hs-disclaimer">
          <Info size={15} />
          <span>
            Kết quả AI chỉ dùng để sàng lọc, tham khảo. Chẩn đoán chính thức và đơn thuốc do bác sĩ đưa ra khi khám
            trực tiếp, xem ở mục <strong>Lịch hẹn &amp; Kết quả khám</strong>.
          </span>
        </div>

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
            <select className="custom-select" value={petFilter} onChange={(e) => setPetFilter(e.target.value)} aria-label="Lọc theo thú cưng">
              <option value="all">Tất cả thú cưng ({historyRecords.length})</option>
              {petOptions.map((p) => (
                <option key={p.key} value={p.key}>{p.name} ({p.count})</option>
              ))}
            </select>
            <select id="history-status-filter" className="custom-select" value={statusFilter} onChange={(e) => setStatusFilter(e.target.value)} aria-label="Lọc theo nhận định bác sĩ">
              <option value="all">Tất cả nhận định</option>
              <option value="unreviewed">Chưa có bác sĩ xem</option>
              <option value="examined">🩺 Đã khám tại viện</option>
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
                <th>Nhận định bác sĩ</th>
                <th>Thời gian</th>
                <th></th>
              </tr>
            </thead>
            <tbody>
              {pageRecords.length === 0 ? (
                <tr>
                  <td colSpan="7" className="text-center py-4">
                    {historyRecords.length === 0 ? 'Chưa có lịch sử quét AI nào.' : 'Không tìm thấy lần quét phù hợp với bộ lọc.'}
                  </td>
                </tr>
              ) : (
                pageRecords.map((rec, i) => {
                  const when = fmtDateTime(rec.created_at);
                  const status = statusOf(rec);
                  return (
                    <tr
                      key={rec.id || i}
                      className="hs-row"
                      onClick={() => setSelectedRecord(rec)}
                      tabIndex={0}
                      onKeyDown={(e) => e.key === 'Enter' && setSelectedRecord(rec)}
                      title="Bấm để xem chi tiết lần quét"
                    >
                      <td>
                        {rec.image_url ? (
                          <img src={rec.image_url} alt="Tổn thương" className="table-thumb" />
                        ) : (
                          <span className="table-thumb-placeholder">🐾</span>
                        )}
                      </td>
                      <td>
                        <strong>{petNameOf(rec)}</strong>
                        <div className="text-muted small">{rec.pets?.species || rec.species || 'Chó/Mèo'}</div>
                      </td>
                      <td>
                        <strong className="text-primary">{rec.disease_name_vi}</strong>
                        <div className="text-muted small">{rec.disease_name_en}</div>
                      </td>
                      <td>
                        <span className="badge-confidence">{Number(rec.confidence || 0).toFixed(1)}%</span>
                      </td>
                      <td>
                        {status === 'examined'
                          ? <span className="badge-verified">🩺 Đã khám tại viện</span>
                          : <ReviewBadge rec={rec} />}
                      </td>
                      <td className="text-muted small">
                        <div>{when.date}</div>
                        {when.time && <div>{when.time}</div>}
                      </td>
                      <td>
                        <span className="hs-view-btn"><Eye size={14} /> Xem</span>
                      </td>
                    </tr>
                  );
                })
              )}
            </tbody>
          </table>
        </div>

        {/* PHÂN TRANG */}
        {filtered.length > 0 && (
          <div className="hs-pagination">
            <div className="hs-page-info">
              Hiển thị <strong>{start + 1}–{Math.min(start + pageSize, filtered.length)}</strong> / {filtered.length} lần quét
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

        {selectedRecord && (
          <CaseDetailModal
            record={selectedRecord}
            onClose={() => setSelectedRecord(null)}
            petRecords={petRecords}
            onSelectRecord={setSelectedRecord}
            linkedAppointment={linkedAppointmentOf(selectedRecord)}
            onBook={onBookFromRecord ? bookFromRecord : undefined}
            onViewExam={onViewExamResult ? (aptId) => { setSelectedRecord(null); onViewExamResult(aptId); } : undefined}
          />
        )}
      </div>
    </div>
  );
}
