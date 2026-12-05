import React, { useState, useMemo } from 'react';
import { RefreshCw, Search, CheckCircle2, Clock, AlertCircle, Edit3 } from 'lucide-react';
import '../../styles/doctorPortal.css';

export default function DoctorReviewQueue({
  queue = [],
  loading = false,
  selectedCase,
  onSelectCase,
  onRefresh
}) {
  const [statusFilter, setStatusFilter] = useState('all'); // 'all' | 'pending' | 'reviewed' | 'agreed' | 'corrected'
  const [searchTerm, setSearchTerm] = useState('');

  // Đếm số lượng ca theo trạng thái chẩn đoán của bác sĩ
  const pendingCount = useMemo(() => queue.filter(item => item.review_status === 'pending').length, [queue]);
  const agreedCount = useMemo(() => queue.filter(item => item.review_status === 'agreed').length, [queue]);
  const correctedCount = useMemo(() => queue.filter(item => item.review_status === 'corrected').length, [queue]);
  const reviewedCount = agreedCount + correctedCount;

  // Lọc danh sách theo trạng thái và từ khóa tìm kiếm
  const filteredQueue = useMemo(() => {
    return queue.filter(item => {
      // 1. Lọc theo trạng thái chẩn đoán
      if (statusFilter === 'pending' && item.review_status !== 'pending') return false;
      if (statusFilter === 'reviewed' && item.review_status === 'pending') return false;
      if (statusFilter === 'agreed' && item.review_status !== 'agreed') return false;
      if (statusFilter === 'corrected' && item.review_status !== 'corrected') return false;

      // 2. Lọc theo từ khóa tìm kiếm (mã ca, loài, giống, bệnh AI đoán, bệnh BS sửa)
      if (searchTerm.trim()) {
        const term = searchTerm.toLowerCase();
        const code = (item.anonymous_code || '').toLowerCase();
        const species = (item.patient_info?.species || '').toLowerCase();
        const breed = (item.patient_info?.breed || '').toLowerCase();
        const diseaseAI = (item.ai_diagnosis?.disease_name_vi || '').toLowerCase();
        const diseaseCorrected = (item.doctor_corrected_disease || '').toLowerCase();
        return code.includes(term) || species.includes(term) || breed.includes(term) || diseaseAI.includes(term) || diseaseCorrected.includes(term);
      }
      return true;
    });
  }, [queue, statusFilter, searchTerm]);

  // Xử lý đổi bộ lọc và tự động chọn ca đầu tiên phù hợp
  const handleFilterChange = (newStatus) => {
    setStatusFilter(newStatus);
    const matched = queue.filter(item => {
      if (newStatus === 'pending') return item.review_status === 'pending';
      if (newStatus === 'reviewed') return item.review_status !== 'pending';
      if (newStatus === 'agreed') return item.review_status === 'agreed';
      if (newStatus === 'corrected') return item.review_status === 'corrected';
      return true;
    });
    if (matched.length > 0 && (!selectedCase || !matched.find(m => m.id === selectedCase.id))) {
      onSelectCase(matched[0]);
    }
  };

  return (
    <div className="card queue-list-card">
      {/* TIÊU ĐỀ & NÚT LÀM MỚI */}
      <div className="flex-between mb-2">
        <h3 className="doc-rv-text-1">
          📋 Ca ảnh AI cần chẩn đoán ({queue.length})
        </h3>
        <button 
          className="btn-icon-refresh" 
          onClick={onRefresh} 
          title="Làm mới hàng đợi"
          disabled={loading}
        >
          <RefreshCw size={14} className={loading ? 'spin' : ''} />
        </button>
      </div>

      {/* THANH LỌC PHÂN LOẠI TRẠNG THÁI: CHỜ KHÁM / ĐÃ KHÁM */}
      <div className="doctor-filter-tabs-bar mb-2 doc-rv-flex-row-1">
        <button
          type="button"
          className={`btn-filter-pill ${statusFilter === 'all' ? 'active' : ''} doc-rv-text-2`}
          onClick={() => handleFilterChange('all')}
        >
          Tất cả ({queue.length})
        </button>

        <button
          type="button"
          className={`btn-filter-pill ${statusFilter === 'pending' ? 'active' : ''} doc-rv-text-2`}
          onClick={() => handleFilterChange('pending')}
         
          title="Các ca mới nhận từ khách hàng, đang chờ Bác sĩ chẩn đoán"
        >
          ⏳ Chờ chẩn đoán ({pendingCount})
        </button>

        <button
          type="button"
          className={`btn-filter-pill ${statusFilter === 'reviewed' ? 'active' : ''} doc-rv-text-2`}
          onClick={() => handleFilterChange('reviewed')}
         
          title="Các ca Bác sĩ đã hoàn tất khám sơ bộ hoặc dán nhãn lại"
        >
          ✓ Đã chẩn đoán ({reviewedCount})
        </button>

        <button
          type="button"
          className={`btn-filter-pill ${statusFilter === 'corrected' ? 'active' : ''} doc-rv-text-2`}
          onClick={() => handleFilterChange('corrected')}
         
          title="Các ca khó AI đoán nhầm và Bác sĩ đã đính chính phục vụ Retrain"
        >
          ✏️ Bác sĩ sửa AI ({correctedCount})
        </button>
      </div>

      {/* Ô TÌM KIẾM NHANH */}
      <div className="search-box-wrap mb-3 doc-rv-block-1">
        <input
          type="text"
          className="custom-input doc-rv-card-box-1"
          placeholder="🔍 Tìm mã ca, loài thú cưng, tên bệnh..."
          value={searchTerm}
          onChange={(e) => setSearchTerm(e.target.value)}
         
        />
      </div>

      {/* DANH SÁCH CA BỆNH */}
      {loading ? (
        <div className="text-center py-4 doc-rv-text-3">
          Đang tải danh sách ca bệnh...
        </div>
      ) : filteredQueue.length === 0 ? (
        <div className="text-center py-4 text-muted doc-rv-text-4">
          {statusFilter === 'pending'
            ? '🎉 Không còn ca ảnh nào chờ chẩn đoán.'
            : statusFilter === 'reviewed'
            ? 'Chưa có ca ảnh nào được chẩn đoán.'
            : statusFilter === 'corrected'
            ? 'Chưa có ca nào bác sĩ sửa chẩn đoán AI.'
            : 'Không tìm thấy ca bệnh nào phù hợp với từ khóa.'}
        </div>
      ) : (
        <div className="queue-items-scroll">
          {filteredQueue.map(item => (
            <div 
              key={item.id}
              className={`queue-item-card ${selectedCase?.id === item.id ? 'active' : ''}`}
              onClick={() => onSelectCase(item)}
            >
              <div className="queue-item-thumb">
                {item.image_url ? (
                  <img src={item.image_url} alt="Bệnh án" />
                ) : (
                  <div className="thumb-dummy">🐾</div>
                )}
              </div>
              <div className="queue-item-info">
                <div className="flex-between">
                  <strong className="anon-code">{item.anonymous_code || 'CA-BENH'}</strong>
                  <span className={`badge-status small ${item.review_status === 'agreed' ? 'badge-success' : item.review_status === 'corrected' ? 'badge-warning' : 'badge-pending'}`}>
                    {item.review_status === 'agreed' 
                      ? '✓ AI đúng' 
                      : item.review_status === 'corrected' 
                      ? '✏️ Bác sĩ sửa AI' 
                      : '⏳ Chờ chẩn đoán'}
                  </span>
                </div>
                <div className="pet-brief">
                  {item.patient_info?.species || 'Thú cưng'}{item.patient_info?.breed ? ` • ${item.patient_info.breed}` : ''}
                </div>
                <div className="ai-brief">
                  {item.review_status === 'corrected' ? (
                    <span className="doc-rv-text-5">
                      BS đính chính: <strong>{item.doctor_corrected_disease}</strong>
                    </span>
                  ) : (
                    <span>
                      AI đoán: <strong>{item.ai_diagnosis?.disease_name_vi}</strong> ({item.ai_diagnosis?.confidence}%)
                    </span>
                  )}
                </div>
              </div>
            </div>
          ))}
        </div>
      )}
    </div>
  );
}

