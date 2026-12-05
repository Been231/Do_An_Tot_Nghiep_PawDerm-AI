import React, { useState, useEffect } from 'react';
import { Home, Sparkles, Heart, CalendarCheck, LogIn, UserPlus, ClipboardList, ScanSearch } from 'lucide-react';
import { petService } from '../services/petService';
import { diagnosisService } from '../services/diagnosisService';
import { appointmentService } from '../services/appointmentService';

import HomeTab from '../components/customer/HomeTab';
import DiagnosisTab from '../components/customer/DiagnosisTab';
import BookingTab from '../components/customer/BookingTab';
import PetsTab from '../components/customer/PetsTab';
import HistoryTab, { readSeenResults, hasExamResult } from '../components/customer/HistoryTab';
import AiHistoryTab from '../components/customer/AiHistoryTab';
import AddPetModal from '../components/customer/AddPetModal';

function GuestPromptCard({ title, desc, onRequireAuth }) {
  return (
    <div className="guest-feature-lock-card animate-fadeIn">
      <div className="guest-lock-art">🐾🔐</div>
      <h3 className="guest-lock-title">{title}</h3>
      <p className="guest-lock-desc">{desc}</p>
      <div className="guest-lock-btns">
        <button type="button" className="ht-btn-primary" onClick={() => onRequireAuth?.('login')}>
          <LogIn size={16} /> Đăng nhập ngay
        </button>
        <button type="button" className="ht-btn-ghost" onClick={() => onRequireAuth?.('register')}>
          <UserPlus size={16} /> Đăng ký tài khoản mới (Gmail OTP)
        </button>
      </div>
    </div>
  );
}

export default function CustomerPage({ currentUser, onRequireAuth }) {
  const CUSTOMER_TAB_URLS = {
    home: '/home',
    diagnose: '/diagnose',
    appointments: '/booking',
    pets: '/pets',
    history: '/history',
    'ai-history': '/ai-history'
  };
  const [activeSubTab, setActiveSubTab] = useState(() => {
    const p = window.location.pathname.replace(/\/+$/, '');
    const found = Object.entries(CUSTOMER_TAB_URLS).find(([, url]) => url === p);
    return found ? found[0] : 'home';
  }); // 'home' | 'diagnose' | 'appointments' | 'pets' | 'history' | 'ai-history'

  useEffect(() => {
    const targetUrl = CUSTOMER_TAB_URLS[activeSubTab] || '/home';
    if (window.location.pathname !== targetUrl) {
      window.history.pushState(null, '', targetUrl);
    }
  }, [activeSubTab]);
  
  // State quản lý thú cưng
  const [pets, setPets] = useState([]);
  const [selectedPetId, setSelectedPetId] = useState('');
  const [loadingPets, setLoadingPets] = useState(false);
  
  // Form thêm thú cưng
  const [showAddPetModal, setShowAddPetModal] = useState(false);
  const [newPetName, setNewPetName] = useState('');
  const [newPetSpecies, setNewPetSpecies] = useState('Chó 🐶');
  const [newPetWeight, setNewPetWeight] = useState('4.5 kg');
  const [newPetNotes, setNewPetNotes] = useState('');
  const [editingPetId, setEditingPetId] = useState(null); // null = thêm mới, có id = đang sửa

  // State Chẩn đoán AI
  const [selectedSymptoms, setSelectedSymptoms] = useState(['Không có']);
  const [dayNumber, setDayNumber] = useState(1);
  const [progressionNotes, setProgressionNotes] = useState('');
  const [imageFile, setImageFile] = useState(null);
  const [imagePreview, setImagePreview] = useState(null);
  const [analyzing, setAnalyzing] = useState(false);
  const [diagnosisResult, setDiagnosisResult] = useState(null);
  const [diagError, setDiagError] = useState('');

  // State Lịch sử chẩn đoán
  const [historyRecords, setHistoryRecords] = useState([]);

  // Dữ liệu đặt lịch chuyển tiếp từ kết quả chẩn đoán AI
  const [bookingInitialData, setBookingInitialData] = useState(null);
  // Phiếu khám cần cuộn tới khi mở từ Lịch sử quét AI
  const [focusAppointmentId, setFocusAppointmentId] = useState(null);
  // Số kết quả khám bác sĩ đã gửi về mà khách chưa xem (nhãn trên thanh menu)
  const [unseenResults, setUnseenResults] = useState(0);
  const refreshUnseenResults = async () => {
    if (!currentUser?.id) {
      setUnseenResults(0);
      return;
    }
    try {
      const apts = await appointmentService.getMyAppointments(currentUser.id);
      const seen = readSeenResults(currentUser.id);
      setUnseenResults((apts || []).filter(a => hasExamResult(a) && !seen.has(a.id)).length);
    } catch {
      /* bỏ qua: chỉ là nhãn gợi ý */
    }
  };
  useEffect(() => {
    if (activeSubTab !== 'history') refreshUnseenResults();
  }, [currentUser, activeSubTab]);

  const handleBookFromDiagnosis = (data) => {
    setBookingInitialData(data);
    setActiveSubTab('appointments');
  };

  useEffect(() => {
    if (currentUser?.id) {
      loadPets();
      loadHistory();
    } else {
      setPets([]);
      setHistoryRecords([]);
    }
  }, [currentUser]);

  const loadPets = async () => {
    if (!currentUser?.id) return;
    setLoadingPets(true);
    try {
      const data = await petService.getPets(currentUser.id);
      setPets(data || []);
      if (data && data.length > 0 && !selectedPetId) {
        setSelectedPetId(data[0].id);
      }
    } catch (e) {
      console.warn('Lỗi tải danh sách thú cưng:', e);
    } finally {
      setLoadingPets(false);
    }
  };

  const loadHistory = async () => {
    if (!currentUser?.id) return;
    try {
      const data = await diagnosisService.getHistory(currentUser.id);
      setHistoryRecords(data || []);
    } catch (e) {
      console.warn('Lỗi tải lịch sử:', e);
    }
  };

  const resetPetForm = () => {
    setEditingPetId(null);
    setNewPetName('');
    setNewPetSpecies('Chó 🐶');
    setNewPetWeight('4.5 kg');
    setNewPetNotes('');
  };

  const openAddPetForm = () => {
    resetPetForm();
    setShowAddPetModal(true);
  };

  const closePetModal = () => {
    setShowAddPetModal(false);
    resetPetForm();
  };

  const handleOpenEditPet = (pet) => {
    setEditingPetId(pet.id);
    setNewPetName(pet.name || '');
    setNewPetSpecies(pet.species?.includes('Mèo') ? 'Mèo 🐱' : 'Chó 🐶');
    setNewPetWeight(pet.weight || '');
    setNewPetNotes(pet.notes || '');
    setShowAddPetModal(true);
  };

  const handleAddPet = async (e) => {
    e.preventDefault();
    if (!currentUser) {
      setShowAddPetModal(false);
      onRequireAuth?.('login');
      return;
    }
    if (!newPetName.trim()) return;
    if (editingPetId) {
      try {
        const res = await petService.updatePet(editingPetId, {
          name: newPetName.trim(),
          species: newPetSpecies,
          weight: newPetWeight.trim() || 'Chưa rõ cân nặng',
          notes: newPetNotes.trim()
        });
        if (res.pet) {
          setPets(pets.map(p => (p.id === editingPetId ? { ...p, ...res.pet } : p)));
        }
        closePetModal();
      } catch (err) {
        alert('Lỗi cập nhật thú cưng: ' + err.message);
      }
      return;
    }
    try {
      const res = await petService.createPet(currentUser.id, {
        name: newPetName.trim(),
        species: newPetSpecies,
        breed: '',
        age: '',
        weight: newPetWeight.trim() || 'Chưa rõ cân nặng',
        notes: newPetNotes.trim()
      });
      if (res.pet) {
        setPets([res.pet, ...pets]);
        setSelectedPetId(res.pet.id);
      }
      closePetModal();
    } catch (err) {
      alert('Lỗi tạo thú cưng: ' + err.message);
    }
  };

  const handleDeletePet = async (petId) => {
    if (!window.confirm('Bạn có chắc chắn muốn xóa hồ sơ thú cưng này?')) return;
    try {
      await petService.deletePet(petId);
      setPets(pets.filter(p => p.id !== petId));
      if (selectedPetId === petId && pets.length > 1) {
        setSelectedPetId(pets.find(p => p.id !== petId)?.id || '');
      }
    } catch (e) {
      alert('Không thể xóa thú cưng: ' + e.message);
    }
  };

  const toggleSymptom = (sym) => {
    if (sym === 'Không có' || sym === 'Không có triệu chứng') {
      if (selectedSymptoms.includes(sym)) {
        setSelectedSymptoms([]);
      } else {
        setSelectedSymptoms([sym]);
      }
      return;
    }

    const withoutNone = selectedSymptoms.filter(s => s !== 'Không có' && s !== 'Không có triệu chứng');
    if (withoutNone.includes(sym)) {
      setSelectedSymptoms(withoutNone.filter(s => s !== sym));
    } else {
      setSelectedSymptoms([...withoutNone, sym]);
    }
  };

  const handleImageChange = (e) => {
    const file = e.target.files[0];
    if (!file) return;
    setImageFile(file);
    const reader = new FileReader();
    reader.onload = () => {
      setImagePreview(reader.result);
    };
    reader.readAsDataURL(file);
    setDiagnosisResult(null);
    setDiagError('');
  };

  const handleCapturedImage = (file, dataUrl) => {
    setImageFile(file);
    setImagePreview(dataUrl);
    setDiagnosisResult(null);
    setDiagError('');
  };

  const handleRunDiagnosis = async () => {
    if (!currentUser) {
      setDiagError('Vui lòng đăng nhập để thực hiện phân tích và lưu kết quả vào bệnh án bé cưng!');
      onRequireAuth?.('login');
      return;
    }

    if (!imageFile) {
      setDiagError('Vui lòng tải lên hoặc chụp ảnh vùng da tổn thương của thú cưng!');
      return;
    }
    setDiagError('');
    setAnalyzing(true);

    try {
      const pet = pets.find(p => p.id === selectedPetId) || {};
      const formData = new FormData();
      formData.append('user_id', currentUser.id);
      if (selectedPetId) formData.append('pet_id', selectedPetId);
      formData.append('pet_name', pet.name || 'Bé cưng');
      formData.append('species', pet.species || 'Chó 🐶');
      formData.append('breed', pet.breed || 'Chưa rõ');
      formData.append('symptoms', JSON.stringify(selectedSymptoms));
      formData.append('day_number', dayNumber);
      formData.append('progression_notes', progressionNotes);
      formData.append('image', imageFile);

      const res = await diagnosisService.runDiagnosis(formData);
      setDiagnosisResult(res.diagnosis);
      if (res.is_valid_image !== false) {
        loadHistory();
      }
    } catch (err) {
      setDiagError(err.message || 'Lỗi phân tích AI!');
    } finally {
      setAnalyzing(false);
    }
  };

  const handleStartDiagnose = (petId = null) => {
    if (petId) {
      setSelectedPetId(petId);
    }
    setActiveSubTab('diagnose');
  };

  const handleOpenAddPet = () => {
    if (!currentUser) {
      onRequireAuth?.('login');
    } else {
      openAddPetForm();
    }
  };

  return (
    <div className="portal-container customer-portal">
      {/* Sub Navigation Bar */}
      <div className="sub-nav-tabs">
        <button 
          className={`sub-tab-btn ${activeSubTab === 'home' ? 'active' : ''}`}
          onClick={() => setActiveSubTab('home')}
        >
          <Home size={16} />
          <span>Trang chủ</span>
        </button>
        <button 
          className={`sub-tab-btn ${activeSubTab === 'diagnose' ? 'active' : ''}`}
          onClick={() => setActiveSubTab('diagnose')}
        >
          <Sparkles size={16} />
          <span>Chẩn đoán AI</span>
        </button>
        <button 
          className={`sub-tab-btn ${activeSubTab === 'appointments' ? 'active' : ''}`}
          onClick={() => setActiveSubTab('appointments')}
        >
          <CalendarCheck size={16} />
          <span>Đặt lịch khám</span>
        </button>
        <button 
          className={`sub-tab-btn ${activeSubTab === 'pets' ? 'active' : ''}`}
          onClick={() => setActiveSubTab('pets')}
        >
          <Heart size={16} />
          <span>Hồ sơ thú cưng</span>
        </button>
        <button 
          className={`sub-tab-btn ${activeSubTab === 'history' ? 'active' : ''}`}
          onClick={() => setActiveSubTab('history')}
        >
          <ClipboardList size={16} />
          <span>Lịch hẹn và kết quả khám</span>
          {unseenResults > 0 && activeSubTab !== 'history' && (
            <span className="sub-tab-badge" title={`${unseenResults} kết quả khám mới`}>{unseenResults}</span>
          )}
        </button>
        <button 
          className={`sub-tab-btn ${activeSubTab === 'ai-history' ? 'active' : ''}`}
          onClick={() => setActiveSubTab('ai-history')}
        >
          <ScanSearch size={16} />
          <span>Lịch sử quét AI</span>
        </button>
      </div>

      {/* TAB 0: TRANG CHỦ */}
      {activeSubTab === 'home' && (
        <HomeTab
          currentUser={currentUser}
          pets={pets}
          historyRecords={historyRecords}
          onStartDiagnose={handleStartDiagnose}
          onOpenAddPetModal={handleOpenAddPet}
          onGoToPets={() => setActiveSubTab('pets')}
          onGoToAppointments={() => setActiveSubTab('appointments')}
          onRequireAuth={onRequireAuth}
        />
      )}

      {/* TAB 1: CHẨN ĐOÁN AI */}
      {activeSubTab === 'diagnose' && (
        <DiagnosisTab
          currentUser={currentUser}
          pets={pets}
          selectedPetId={selectedPetId}
          setSelectedPetId={setSelectedPetId}
          onOpenAddPetModal={handleOpenAddPet}
          dayNumber={dayNumber}
          setDayNumber={setDayNumber}
          selectedSymptoms={selectedSymptoms}
          toggleSymptom={toggleSymptom}
          progressionNotes={progressionNotes}
          setProgressionNotes={setProgressionNotes}
          imagePreview={imagePreview}
          handleImageChange={handleImageChange}
          handleCapturedImage={handleCapturedImage}
          diagError={diagError}
          analyzing={analyzing}
          handleRunDiagnosis={handleRunDiagnosis}
          diagnosisResult={diagnosisResult}
          onBookAppointment={handleBookFromDiagnosis}
        />
      )}

      {/* TAB 2: ĐẶT LỊCH KHÁM TẠI BỆNH VIỆN PAWDERM */}
      {activeSubTab === 'appointments' && (
        !currentUser ? (
          <GuestPromptCard
            title="Đặt lịch khám tại Bệnh viện thú y PawDerm"
            desc="Đăng nhập để đặt lịch khám trực tiếp với Bác sĩ chuyên khoa, nhận kết quả khám sơ bộ và hướng dẫn chuẩn bị điều trị."
            onRequireAuth={onRequireAuth}
          />
        ) : (
          <BookingTab
            currentUser={currentUser}
            pets={pets}
            initialBookingData={bookingInitialData}
            onOpenAddPetModal={handleOpenAddPet}
            onRequireAuth={onRequireAuth}
            recentDiagnosis={diagnosisResult}
            historyRecords={historyRecords}
            onGoToHistory={(mode) => setActiveSubTab(mode === 'ai' ? 'ai-history' : 'history')}
          />
        )
      )}

      {/* TAB 3: HỒ SƠ THÚ CƯNG */}
      {activeSubTab === 'pets' && (
        !currentUser ? (
          <GuestPromptCard
            title="Quản lý hồ sơ thú cưng"
            desc="Đăng nhập để thêm danh sách chó mèo của bạn, ghi chú cân nặng, chủng loài và theo dõi lịch sử bệnh án chi tiết."
            onRequireAuth={onRequireAuth}
          />
        ) : (
          <PetsTab
            pets={pets}
            onOpenAddPetModal={openAddPetForm}
            handleDeletePet={handleDeletePet}
            onEditPet={handleOpenEditPet}
            onSelectPetToDiagnose={(id) => {
              setSelectedPetId(id);
              setActiveSubTab('diagnose');
            }}
          />
        )
      )}

      {/* TAB 4: LỊCH HẸN & KẾT QUẢ KHÁM */}
      {activeSubTab === 'history' && (
        !currentUser ? (
          <GuestPromptCard
            title="Lịch hẹn và kết quả khám"
            desc="Đăng nhập để theo dõi lịch khám tại viện, số thứ tự, kết quả chẩn đoán và đơn thuốc bác sĩ gửi về sau khi khám."
            onRequireAuth={onRequireAuth}
          />
        ) : (
          <HistoryTab
            currentUser={currentUser}
            onGoToBooking={() => setActiveSubTab('appointments')}
            onBookFollowUp={handleBookFromDiagnosis}
            focusAppointmentId={focusAppointmentId}
            onFocusHandled={() => setFocusAppointmentId(null)}
            onResultsSeen={() => setUnseenResults(0)}
          />
        )
      )}

      {/* TAB 5: LỊCH SỬ QUÉT AI */}
      {activeSubTab === 'ai-history' && (
        !currentUser ? (
          <GuestPromptCard
            title="Lịch sử quét AI"
            desc="Đăng nhập để xem lại các lần chụp ảnh da, so sánh diễn tiến của từng bé và đặt lịch khám từ kết quả AI."
            onRequireAuth={onRequireAuth}
          />
        ) : (
          <AiHistoryTab
            currentUser={currentUser}
            historyRecords={historyRecords}
            loadHistory={loadHistory}
            onBookFromRecord={handleBookFromDiagnosis}
            onViewExamResult={(aptId) => {
              setFocusAppointmentId(aptId);
              setActiveSubTab('history');
            }}
          />
        )
      )}

      {/* MODAL THÊM THÚ CƯNG MỚI */}
      {currentUser && (
        <AddPetModal
          show={showAddPetModal}
          onClose={closePetModal}
          onSubmit={handleAddPet}
          isEditing={Boolean(editingPetId)}
          petName={newPetName}
          setPetName={setNewPetName}
          species={newPetSpecies}
          setSpecies={setNewPetSpecies}
          weight={newPetWeight}
          setWeight={setNewPetWeight}
          notes={newPetNotes}
          setNotes={setNewPetNotes}
        />
      )}
    </div>
  );
}
