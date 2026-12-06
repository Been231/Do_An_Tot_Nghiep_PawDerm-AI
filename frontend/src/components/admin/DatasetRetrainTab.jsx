import React, { useState, useEffect } from 'react';
import { Filter, Download, Terminal, History } from 'lucide-react';
import { adminService } from '../../services/adminService';
import '../../styles/adminPortal.css';

function strId(id) {
  if (!id) return 'ITEM';
  return String(id).slice(0, 6).toUpperCase();
}

function fmtPct(v) {
  return typeof v === 'number' ? `${v.toFixed(1)}%` : '—';
}

function fmtDate(iso) {
  if (!iso) return '—';
  const d = new Date(iso);
  return Number.isNaN(d.getTime()) ? '—' : d.toLocaleDateString('vi-VN');
}

const RETRAIN_STEPS = [
  'Bấm "Xuất dữ liệu (JSON)" bên dưới để lấy các ca Bác sĩ đã đính chính.',
  'Khoanh vùng tổn thương cho các ảnh đó (ví dụ trên Roboflow) rồi gộp vào dataset YOLOv8.',
  'Nén dataset, tải lên Google Drive và chạy notebook colab/train_pawderm_colab.ipynb (GPU T4).',
  'Tải thư mục export về máy, chạy: python scripts/register_model.py <thư mục export>',
  'Kiểm tra thử ở máy rồi commit và push. Railway tự build lại với mô hình mới.'
];

export default function DatasetRetrainTab({
  dataset,
  onlyCorrected,
  setOnlyCorrected,
  loadDataset,
  handleExportDataset
}) {
  const [retrainStatus, setRetrainStatus] = useState(null);
  const [retrainHistory, setRetrainHistory] = useState([]);
  const [showGuide, setShowGuide] = useState(true);
  const [showHistoryModal, setShowHistoryModal] = useState(false);

  useEffect(() => {
    Promise.all([adminService.getRetrainStatus(), adminService.getRetrainHistory()])
      .then(([st, hist]) => {
        setRetrainStatus(st);
        setRetrainHistory(hist);
      })
      .catch((e) => console.error('Lỗi tải thông tin mô hình:', e));
  }, []);

  const current = retrainStatus?.current_model;
  const metrics = current?.metrics || {};
  const hardCount = retrainStatus?.hard_samples_count ?? dataset.filter(d => d.review_status === 'corrected').length;
  const newHard = retrainStatus?.new_hard_samples ?? hardCount;
  const threshold = retrainStatus?.threshold ?? 5;
  const isReady = newHard >= threshold;
  const baseMap = retrainStatus?.baseline_mAP50;
  const isBaseline = !current || current.version === retrainStatus?.baseline_version;

  return (
    <div className="dataset-mgmt-section">
      {/* 1. KHỐI THÔNG TIN MÔ HÌNH VÀ ACTIVE LEARNING */}
      <div className="card active-learning-hub-card mb-4 adm-rt-card-box-1">
        <div className="flex-between flex-wrap gap-3 mb-3">
          <div>
            <div className="adm-rt-flex-row-1">
              <span className="adm-rt-text-1">⚡</span>
              <h2 className="adm-rt-text-2">
                Mô hình AI và huấn luyện lại (Active Learning)
              </h2>
              <span className="badge-pill adm-rt-card-box-2">
                Phiên bản đang chạy: {current?.version || 'Chưa ghi nhận'}
              </span>
            </div>
            <p className="adm-rt-text-3">
              {current
                ? `${current.base_model || 'YOLOv8'} · ${current.epochs ?? '?'} epoch · huấn luyện trên ${current.trained_on || '—'} · ngày ${fmtDate(current.trained_at)}`
                : 'Chưa có models/model_registry.json, chưa có số liệu mô hình.'}
            </p>
          </div>

          <div className="adm-rt-flex-row-2">
            <button
              type="button"
              className="btn-filter-pill adm-rt-text-4"
              onClick={() => setShowHistoryModal(true)}
            >
              <History size={14} />
              <span>Lịch sử phiên bản ({retrainHistory.length})</span>
            </button>
          </div>
        </div>

        {/* CÁC THẺ CHỈ SỐ (đo thật bằng ultralytics val trên tập valid) */}
        <div className="adm-rt-grid-1">
          <div className="adm-rt-card-box-3">
            <div className="adm-rt-flex-between-1">
              <span>Mẫu khó mới (Bác sĩ đính chính)</span>
              <span>🎯</span>
            </div>
            <div className="adm-rt-text-6">
              {retrainStatus && retrainStatus.hard_samples_count === null ? '—' : newHard}{' '}
              <span className="adm-rt-text-7">/ {threshold} mẫu</span>
            </div>
            <div className="adm-rt-text-8">
              {isReady ? '✓ Đã đủ ngưỡng, nên huấn luyện lại' : `Cần thêm ${Math.max(threshold - newHard, 0)} ca để đạt ngưỡng`}
            </div>
          </div>

          <div className="adm-rt-card-box-3">
            <div className="adm-rt-flex-between-1">
              <span>mAP@0.5 / mAP@0.5:0.95</span>
              <span>📈</span>
            </div>
            <div className="adm-rt-text-9">
              {fmtPct(metrics.mAP50)} <span className="adm-rt-text-7">/ {fmtPct(metrics.mAP50_95)}</span>
            </div>
            <div className="adm-rt-text-10">
              {isBaseline || typeof baseMap !== 'number' || typeof metrics.mAP50 !== 'number'
                ? `Đo trên tập ${metrics.split || 'valid'}`
                : `${metrics.mAP50 - baseMap >= 0 ? '+' : ''}${(metrics.mAP50 - baseMap).toFixed(1)}% so với ${retrainStatus.baseline_version}`}
            </div>
          </div>

          <div className="adm-rt-card-box-3">
            <div className="adm-rt-flex-between-1">
              <span>Precision / Recall</span>
              <span>🔬</span>
            </div>
            <div className="adm-rt-text-11">
              {fmtPct(metrics.precision)} / {fmtPct(metrics.recall)}
            </div>
            <div className="adm-rt-text-12">
              Đo trên tập {metrics.split || 'valid'}
            </div>
          </div>

          <div className="adm-rt-card-box-3">
            <div className="adm-rt-flex-between-1">
              <span>Dữ liệu huấn luyện</span>
              <span>🗂️</span>
            </div>
            <div className="adm-rt-text-13">
              {current?.dataset?.train_images ?? '—'} ảnh train
            </div>
            <div className="adm-rt-text-14">
              {current?.dataset
                ? `${current.dataset.valid_images ?? '?'} valid · ${current.dataset.test_images ?? '?'} test · ${current.hard_samples ?? 0} ca khó đã học`
                : 'Chưa ghi nhận'}
            </div>
          </div>
        </div>

        {current?.metrics?.per_class_mAP50_95 && (
          <div className="adm-rt-class-row">
            <span className="adm-rt-text-17">mAP@0.5:0.95 theo lớp:</span>
            {Object.entries(current.metrics.per_class_mAP50_95).map(([name, v]) => (
              <span key={name} className="adm-rt-class-chip">{name}: {fmtPct(v)}</span>
            ))}
          </div>
        )}

        {/* HƯỚNG DẪN QUY TRÌNH HUẤN LUYỆN LẠI */}
        <div className="adm-rt-block-2">
          <div className="flex-between mb-2">
            <button
              type="button"
              onClick={() => setShowGuide(!showGuide)}
              className="adm-rt-flex-row-3"
            >
              <Terminal size={14} />
              <span>{showGuide ? 'Ẩn quy trình huấn luyện lại' : 'Xem quy trình huấn luyện lại'}</span>
            </button>
            <span className="adm-rt-text-17">
              Huấn luyện trên Google Colab (GPU), server chỉ chạy suy luận
            </span>
          </div>

          {showGuide && (
            <ol className="adm-rt-steps">
              {RETRAIN_STEPS.map((step, i) => (
                <li key={i}>{step}</li>
              ))}
            </ol>
          )}
          {current?.notes && <p className="adm-rt-note">ℹ️ {current.notes}</p>}
        </div>
      </div>

      {/* 2. KHỐI QUẢN LÝ DANH SÁCH ẢNH VÀ XUẤT DATASET */}
      <div className="card dataset-mgmt-section">
        <div className="card-header flex-between flex-wrap gap-2">
          <div>
            <h2 className="adm-rt-text-19">
              Kho ảnh và mẫu huấn luyện ({dataset.length} mẫu)
            </h2>
            <p className="card-subtitle">
              Xem tổng hợp tất cả ảnh người dùng tải lên, lọc các ca Bác sĩ xác nhận SAI để xuất dữ liệu huấn luyện lại
            </p>
          </div>

          <div className="dataset-actions-group">
            <button 
              className={`btn-filter-pill ${onlyCorrected ? 'active' : ''}`}
              onClick={() => {
                const next = !onlyCorrected;
                setOnlyCorrected(next);
                loadDataset(next);
              }}
            >
              <Filter size={14} />
              <span>{onlyCorrected ? 'Đang lọc: Ca bác sĩ đính chính' : 'Lọc ca bác sĩ đính chính'}</span>
            </button>

            <button className="btn-primary-gradient" onClick={handleExportDataset}>
              <Download size={16} />
              <span>Xuất dữ liệu (JSON)</span>
            </button>
          </div>
        </div>

        <div className="dataset-gallery-grid mt-4">
          {dataset.map((item, idx) => (
            <div key={item.id || idx} className="card dataset-image-card">
              <div className="dataset-thumb-wrapper">
                {item.image_url ? (
                  <img src={item.image_url} alt="Dataset sample" className="dataset-thumb-img" />
                ) : (
                  <div className="thumb-dummy-large">🐾</div>
                )}
                <span className={`dataset-review-badge ${item.review_status === 'corrected' ? 'corrected' : item.review_status === 'agreed' ? 'agreed' : 'pending'}`}>
                  {item.review_status === 'corrected' ? '✏️ Bác sĩ đã sửa' : item.review_status === 'agreed' ? '✓ Đã xác nhận' : 'Chưa thẩm định'}
                </span>
              </div>

              <div className="dataset-info-body">
                <div className="mb-1">
                  <span className="text-muted small">AI đoán ban đầu:</span>
                  <div><strong className="text-primary">{item.disease_name_vi}</strong> ({item.confidence}%)</div>
                </div>

                {item.review_status === 'corrected' && (
                  <div className="correction-highlight mb-2">
                    <span className="text-warning small font-bold">🎯 Bác sĩ sửa lại (Ground Truth):</span>
                    <div className="font-bold text-success">{item.doctor_corrected_disease}</div>
                  </div>
                )}

                {item.doctor_notes && (
                  <p className="dataset-doc-note">
                    "{item.doctor_notes}"
                  </p>
                )}

                <div className="text-date mt-2">
                  Mã bản ghi: #{strId(item.id)}
                </div>
              </div>
            </div>
          ))}
        </div>
      </div>

      {/* 3. MODAL LỊCH SỬ CÁC PHIÊN BẢN MÔ HÌNH */}
      {showHistoryModal && (
        <div
          className="pf-overlay adm-rt-flex-between-2"
          onClick={() => setShowHistoryModal(false)}
        >
          <div
            className="pf-modal-clean adm-rt-card-box-7"
            onClick={(e) => e.stopPropagation()}
          >
            <div className="flex-between mb-3">
              <div className="adm-rt-flex-row-4">
                <History size={18} className="adm-rt-text-20" />
                <h3 className="adm-rt-text-21">Lịch sử các phiên bản mô hình</h3>
              </div>
              <button
                type="button"
                className="pf-close"
                onClick={() => setShowHistoryModal(false)}
              >
                ✕
              </button>
            </div>

            <p className="adm-rt-text-22">
              Mỗi dòng là một lần huấn luyện thật, chỉ số đo bằng ultralytics val() trên tập valid.
            </p>

            <div className="history-table-wrapper adm-rt-block-3">
              <table className="admin-table adm-rt-text-23">
                <thead>
                  <tr>
                    <th>Phiên bản</th>
                    <th>Mô hình gốc</th>
                    <th>Nơi huấn luyện</th>
                    <th>Epoch</th>
                    <th>Mẫu khó</th>
                    <th>mAP@0.5</th>
                    <th>Precision / Recall</th>
                    <th>Ngày</th>
                  </tr>
                </thead>
                <tbody>
                  {retrainHistory.length === 0 && (
                    <tr><td colSpan={8}>Chưa có phiên bản nào được ghi nhận.</td></tr>
                  )}
                  {retrainHistory.map((run, i) => (
                    <tr key={run.version || i}>
                      <td>
                        <span className="adm-rt-card-box-8">{run.version}</span>
                        {run.deployed && <span className="adm-rt-deployed"> ● đang chạy</span>}
                      </td>
                      <td>{run.base_model || '—'}</td>
                      <td>{run.trained_on || '—'}</td>
                      <td>{run.epochs ?? '—'}</td>
                      <td><strong className="adm-rt-text-16">{run.hard_samples ?? 0} ca</strong></td>
                      <td><strong className="adm-rt-text-24">{fmtPct(run.metrics?.mAP50)}</strong></td>
                      <td>{fmtPct(run.metrics?.precision)} / {fmtPct(run.metrics?.recall)}</td>
                      <td>{fmtDate(run.trained_at)}</td>
                    </tr>
                  ))}
                </tbody>
              </table>
            </div>

            <div className="adm-rt-block-4">
              <button
                type="button"
                className="btn-filter-pill active"
                onClick={() => setShowHistoryModal(false)}
              >
                Đóng
              </button>
            </div>
          </div>
        </div>
      )}
    </div>
  );
}
