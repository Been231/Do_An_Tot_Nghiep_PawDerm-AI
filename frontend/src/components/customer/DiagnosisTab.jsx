import React, { useState, useRef } from 'react';
import { Camera, Upload, HelpCircle, X } from 'lucide-react';
import DiagnosisResult from './DiagnosisResult';
import LiveCameraModal from './LiveCameraModal';
import CameraGuide from './CameraGuide';
import '../../styles/diagnosisPortal.css';

export default function DiagnosisTab({
  currentUser = null,
  pets = [],
  selectedPetId,
  setSelectedPetId,
  onOpenAddPetModal,
  selectedSymptoms = [],
  toggleSymptom,
  imagePreview,
  handleImageChange,
  handleCapturedImage,
  diagError,
  analyzing,
  handleRunDiagnosis,
  diagnosisResult,
  onBookAppointment
}) {
  const fileInputRef = useRef(null);
  const [selectedSpecies, setSelectedSpecies] = useState('dog');
  const [isCameraOpen, setIsCameraOpen] = useState(false);
  const [showGuideModal, setShowGuideModal] = useState(false);
  const [showAiBoxes, setShowAiBoxes] = useState(true);
  const aiBoxes = Array.isArray(diagnosisResult?.bounding_boxes) ? diagnosisResult.bounding_boxes : [];

  // Lọc danh sách thú cưng theo loài
  const filteredPets = pets.filter(p => {
    if (selectedSpecies === 'dog') return !p.species || p.species.includes('Chó') || p.species.includes('🐶');
    if (selectedSpecies === 'cat') return p.species?.includes('Mèo') || p.species?.includes('🐱');
    return true;
  });

  const selectedPet = pets?.find(p => p.id === selectedPetId) 
    || filteredPets[0] 
    || pets?.[0] 
    || { name: 'Bé cưng', species: selectedSpecies === 'cat' ? 'Mèo 🐱' : 'Chó 🐶' };

  const handleSelectSpecies = (species) => {
    setSelectedSpecies(species);
    // Tự động chuyển selectedPet sang bé đầu tiên của loài đó nếu có
    const match = pets.find(p => {
      if (species === 'dog') return !p.species || p.species.includes('Chó') || p.species.includes('🐶');
      if (species === 'cat') return p.species?.includes('Mèo') || p.species?.includes('🐱');
      return true;
    });
    if (match) setSelectedPetId(match.id);
  };

  const SYMPTOMS_LIST = [
    'Không có',
    'Gãi ngứa',
    'Rụng lông',
    'Đốm tròn rụng lông',
    'Đỏ da',
    'Vảy gàu',
    'Da sần sùi',
    'Mụn mủ',
    'Chảy dịch',
    'Mùi hôi tanh',
    'Ve rận',
    'Liếm cắn liên tục'
  ];

  return (
    <div className="diagnose-two-column-layout">
      {/* CỘT TRÁI: 2 THẺ (CHỌN THÚ CƯNG & PHÂN TÍCH HÌNH ẢNH AI) */}
      <div className="diag-left-column">
        {/* THẺ 1: CHỌN THÚ CƯNG */}
        <div className="card pet-select-card">
          <div className="card-header-clean">
            <h3 className="card-title-plain">Chọn thú cưng khám bệnh</h3>
          </div>
          <div className="pet-select-clean-row">
            <div className="species-pills-group">
              <button
                type="button"
                className={`species-clean-pill ${selectedSpecies === 'dog' ? 'active' : ''}`}
                onClick={() => handleSelectSpecies('dog')}
              >
                🐶 Cún ({pets.filter(p => !p.species || p.species.includes('Chó') || p.species.includes('🐶')).length})
              </button>
              <button
                type="button"
                className={`species-clean-pill ${selectedSpecies === 'cat' ? 'active' : ''}`}
                onClick={() => handleSelectSpecies('cat')}
              >
                🐱 Mèo ({pets.filter(p => p.species?.includes('Mèo') || p.species?.includes('🐱')).length})
              </button>
            </div>

            {/* Chọn bé cưng cụ thể trong danh sách */}
            {filteredPets.length > 0 ? (
              <div className="pet-selector-dropdown-wrap">
                <select
                  className="clean-select-pill pet-select-dropdown"
                  value={selectedPet?.id || ''}
                  onChange={(e) => setSelectedPetId(e.target.value)}
                  title="Chọn bé cưng"
                >
                  {filteredPets.map(p => (
                    <option key={p.id} value={p.id}>
                      🐾 {p.name} - {p.species || 'Chó cưng'} {p.weight ? `(${p.weight})` : ''}
                    </option>
                  ))}
                </select>
              </div>
            ) : (
              <button 
                type="button"
                className="pet-current-pill empty" 
                onClick={onOpenAddPetModal}
                title="Thêm bé cưng thuộc loài này"
              >
                <span className="pet-pill-title">+ Thêm bé {selectedSpecies === 'cat' ? 'mèo' : 'cún'} mới</span>
              </button>
            )}
          </div>
        </div>

        {/* THẺ 2: PHÂN TÍCH HÌNH ẢNH AI */}
        <div className="card diag-image-card mt-3">
          <div className="card-header-clean flex-between dg-tab-flex-between-1">
            <h3 className="card-title-plain">Phân tích hình ảnh AI</h3>
            <button
              type="button"
              className="btn-camera-guide-trigger dg-tab-flex-row-1"
              onClick={() => setShowGuideModal(true)}
              title="Xem hướng dẫn chụp ảnh đạt chuẩn y tế"
            >
              <HelpCircle size={14} />
              <span>Chuẩn chụp ảnh y tế</span>
            </button>
          </div>

          {/* KHUNG NGẮM CAMERA VIEWPORT HUD */}
          <div 
            className="camera-viewfinder-clean"
            onClick={() => fileInputRef.current?.click()}
          >
            {imagePreview ? (
              <div className="dg-tab-size-box-1">
                <img src={imagePreview} alt="Tổn thương da" className="viewfinder-img" />
                {showAiBoxes && aiBoxes.map((box, bIdx) => (
                  <div
                    key={bIdx}
                    className="dg-tab-pos-layer-1" style={{ left: `${box.x_pct}%`, top: `${box.y_pct}%`, width: `${box.w_pct}%`, height: `${box.h_pct}%` }}
                  >
                    <span
                      className="dg-tab-pos-layer-2"
                    >
                      🎯 YOLOv8: {box.label} ({box.confidence}%)
                    </span>
                  </div>
                ))}
                {aiBoxes.length > 0 && (
                  <button
                    type="button"
                    onClick={(e) => {
                      e.stopPropagation();
                      setShowAiBoxes(prev => !prev);
                    }}
                    className="dg-tab-pos-layer-3" style={{ background: showAiBoxes ? 'rgba(220, 38, 38, 0.92)' : 'rgba(15, 23, 42, 0.78)' }}
                  >
                    {showAiBoxes ? '🎯 Ẩn vùng AI khoanh' : '🎯 Hiện vùng AI khoanh'}
                  </button>
                )}
              </div>
            ) : (
              <div className="viewfinder-demo-bg">
                <div className="sample-lesion-sim"></div>
              </div>
            )}

            {/* 4 Khung góc căn cự ly màu trắng [ ] */}
            <div className="vf-corner tl"></div>
            <div className="vf-corner tr"></div>
            <div className="vf-corner bl"></div>
            <div className="vf-corner br"></div>

            {/* Tâm lấy nét chữ thập trung tâm */}
            <div className="vf-center-focus">
              <div className="vf-crosshair">+</div>
            </div>

            {/* Lưới tọa độ chụp y khoa (Rule of thirds) */}
            <div className="vf-grid-h1"></div>
            <div className="vf-grid-h2"></div>
            <div className="vf-grid-v1"></div>
            <div className="vf-grid-v2"></div>

            {/* Cụm nút hành động: Chụp Live Camera hoặc Tải ảnh */}
            <div className="vf-actions-cluster">
              <button 
                type="button" 
                className="vf-capture-btn camera"
                onClick={(e) => {
                  e.stopPropagation();
                  setIsCameraOpen(true);
                }}
                title="Bật webcam hoặc camera thiết bị để chụp trực tiếp"
              >
                <Camera size={15} /> Chụp trực tiếp
              </button>

              <button 
                type="button" 
                className="vf-capture-btn upload"
                onClick={(e) => {
                  e.stopPropagation();
                  fileInputRef.current?.click();
                }}
                title="Chọn ảnh có sẵn trong máy"
              >
                <Upload size={15} /> Tải ảnh lên
              </button>
            </div>
          </div>

          <input 
            type="file" 
            ref={fileInputRef} 
            onChange={handleImageChange} 
            accept="image/*" 
            className="dg-tab-block-1" 
          />

          {/* MODAL CAMERA LIVE STREAMING */}
          <LiveCameraModal 
            isOpen={isCameraOpen}
            onClose={() => setIsCameraOpen(false)}
            onCapture={(file, dataUrl) => {
              if (handleCapturedImage) {
                handleCapturedImage(file, dataUrl);
              } else if (file) {
                handleImageChange?.({ target: { files: [file] } });
              }
            }}
          />

          {/* TRIỆU CHỨNG LÂM SÀNG */}
          <div className="symptoms-section mt-4">
            <label className="section-label-plain">Triệu chứng quan sát được (Chọn các biểu hiện của bé):</label>
            <div className="symptoms-clean-pills">
              {SYMPTOMS_LIST.map((sym) => {
                const isNone = sym === 'Không có';
                const isActive = selectedSymptoms.includes(sym);
                return (
                  <button
                    key={sym}
                    type="button"
                    className={`symptom-pill-clean ${isNone ? 'pill-none' : ''} ${isActive ? 'active' : ''}`}
                    onClick={() => toggleSymptom(sym)}
                  >
                    {isNone ? '🌿 Không có' : sym}
                  </button>
                );
              })}
            </div>
          </div>

          {diagError && (
            <div className="alert-error-banner mt-3">
              <span>{diagError}</span>
            </div>
          )}

          {/* NÚT BẮT ĐẦU CHẨN ĐOÁN AI */}
          <button 
            type="button"
            className={`btn-terracotta-full mt-4 ${analyzing ? 'loading' : ''}`}
            onClick={handleRunDiagnosis}
            disabled={analyzing}
          >
            {analyzing ? 'Mô hình AI đang quét & phân tích...' : 'Bắt đầu chẩn đoán AI'}
          </button>
        </div>
      </div>

      {/* CỘT PHẢI: KẾT QUẢ CHẨN ĐOÁN */}
      <div className="diag-right-column">
        <DiagnosisResult
          diagnosisResult={diagnosisResult}
          pet={selectedPet}
          owner={currentUser}
          imageUrl={imagePreview}
          onBookAppointment={onBookAppointment}
          onOpenGuide={() => setShowGuideModal(true)}
        />
      </div>

      {/* MODAL HƯỚNG DẪN CĂN GÓC CHỤP ẢNH Y TẾ */}
      {showGuideModal && (
        <div className="auth-modal-overlay" onClick={() => setShowGuideModal(false)}>
          <div className="card modal-dialog-box animate-fadeIn dg-tab-card-box-1" onClick={(e) => e.stopPropagation()}>
            <div className="flex-between mb-3 dg-tab-flex-between-1">
              <h3 className="dg-tab-flex-row-2">
                📸 Hướng Dẫn Căn Khung Chụp Chuẩn Y Tế
              </h3>
              <button
                type="button"
                onClick={() => setShowGuideModal(false)}
                title="Đóng"
                className="dg-tab-card-box-2"
              >
                <X size={20} />
              </button>
            </div>

            <CameraGuide
              imagePreview={imagePreview}
              onFileSelect={(e) => {
                handleImageChange(e);
                setShowGuideModal(false);
              }}
              fileInputRef={fileInputRef}
            />

            <div className="dg-tab-block-2">
              <button
                type="button"
                className="btn-terracotta-full dg-tab-block-3"
                onClick={() => setShowGuideModal(false)}
              >
                Đã hiểu & Quay lại chụp ảnh
              </button>
            </div>
          </div>
        </div>
      )}
    </div>
  );
}
