import React, { useState, useEffect } from 'react';
import './App.css';
import AuthPage from './pages/AuthPage';
import CustomerPage from './pages/CustomerPage';
import DoctorPage from './pages/DoctorPage';
import AdminPage from './pages/AdminPage';
import NotificationBell from './components/common/NotificationBell';
import ProfileModal from './components/common/ProfileModal';
import { LogOut, ChevronDown, LogIn, UserPlus, UserCog, KeyRound } from 'lucide-react';
import { getTokenExpiry } from './services/apiConfig';

export default function App() {
  const [currentUser, setCurrentUser] = useState(null);
  const [showUserMenu, setShowUserMenu] = useState(false);
  const [authModal, setAuthModal] = useState({ open: false, initialTab: 'login' });
  const [profileModal, setProfileModal] = useState({ open: false, tab: 'info' });
  const [routeNotice, setRouteNotice] = useState('');

  // Đảm bảo giao diện luôn chạy ở chế độ chuẩn sáng (Warm Light Theme)
  useEffect(() => {
    document.documentElement.removeAttribute('data-theme');
    localStorage.removeItem('pawderm_theme');
  }, []);

  // Khôi phục session từ localStorage (chỉ khi JWT còn hạn, vì mọi API đều yêu cầu token hợp lệ)
  useEffect(() => {
    const saved = localStorage.getItem('pawderm_user');
    if (!saved) return;
    try {
      const parsed = JSON.parse(saved);
      // Phiên demo offline (backend tắt) không có token -> giữ nguyên
      if (!parsed?.offline && getTokenExpiry() <= Date.now()) {
        localStorage.removeItem('pawderm_user');
        localStorage.removeItem('pawderm_token');
        return;
      }
      setCurrentUser(parsed);
    } catch (e) {
      console.error('Lỗi đọc session:', e);
    }
  }, []);

  // Tự đăng xuất khi JWT hết hạn trong lúc đang dùng
  useEffect(() => {
    if (!currentUser || currentUser.offline) return undefined;
    const msLeft = getTokenExpiry() - Date.now();
    const timer = setTimeout(() => {
      localStorage.removeItem('pawderm_user');
      localStorage.removeItem('pawderm_token');
      setCurrentUser(null);
      setRouteNotice('Phiên đăng nhập đã hết hạn, vui lòng đăng nhập lại.');
      setTimeout(() => setRouteNotice(''), 4500);
    }, Math.max(0, Math.min(msLeft, 2147483647)));
    return () => clearTimeout(timer);
  }, [currentUser]);

  const handleLogout = () => {
    localStorage.removeItem('pawderm_user');
    localStorage.removeItem('pawderm_token');
    setCurrentUser(null);
    setShowUserMenu(false);
  };

  const handleLoginSuccess = (user) => {
    const clean = { ...(user || {}) };
    delete clean.view_role;
    setCurrentUser(clean);
    localStorage.setItem('pawderm_user', JSON.stringify(clean));
    setAuthModal({ open: false, initialTab: 'login' });
  };

  const handleOpenAuth = (tab = 'login') => {
    setAuthModal({ open: true, initialTab: tab });
  };

  const handleOpenProfile = (tab = 'info') => {
    setShowUserMenu(false);
    setProfileModal({ open: true, tab });
  };

  const handleProfileUpdated = (updatedUser) => {
    const merged = { ...currentUser, ...updatedUser };
    setCurrentUser(merged);
    localStorage.setItem('pawderm_user', JSON.stringify(merged));
  };

  const realRole = currentUser?.role || 'guest';
  const activeRole = currentUser ? realRole : 'customer';

  // Đồng bộ URL sạch (/home, /diagnose, /booking, /pets, /history, /ai-history, /doctor/..., /admin/...) & RBAC Route Guard
  useEffect(() => {
    const defaultPath = activeRole === 'admin' ? '/admin/dashboard' : activeRole === 'doctor' ? '/doctor/appointments' : '/home';
    const customerPaths = ['/home', '/diagnose', '/booking', '/pets', '/history', '/ai-history'];
    const enforceRoute = () => {
      const p = window.location.pathname.replace(/\/+$/, '') || '/';
      const isAdminPath = p === '/admin' || p.startsWith('/admin/');
      const isDoctorPath = p === '/doctor' || p.startsWith('/doctor/');
      if ((isAdminPath && activeRole !== 'admin') || (isDoctorPath && activeRole !== 'doctor')) {
        setRouteNotice(`Truy cập bị từ chối: tài khoản hiện tại không có quyền mở đường dẫn ${p}.`);
        window.history.replaceState(null, '', defaultPath);
        setTimeout(() => setRouteNotice(''), 4500);
        return;
      }
      if (activeRole === 'admin' && !isAdminPath) {
        window.history.replaceState(null, '', defaultPath);
      } else if (activeRole === 'doctor' && !isDoctorPath) {
        window.history.replaceState(null, '', defaultPath);
      } else if (activeRole === 'customer' && !customerPaths.includes(p)) {
        window.history.replaceState(null, '', defaultPath);
      }
    };
    enforceRoute();
    window.addEventListener('popstate', enforceRoute);
    return () => window.removeEventListener('popstate', enforceRoute);
  }, [activeRole]);

  return (
    <div className={`pawderm-app-root ${activeRole === 'admin' || activeRole === 'doctor' ? 'admin-mode-root' : ''}`}>
      {/* HEADER ĐIỀU HÀNH CHÍNH */}
      <header className={`app-main-header ${activeRole === 'admin' || activeRole === 'doctor' ? 'admin-mode-header' : ''}`}>
        <div className="header-left">
          <div className="logo-brand-pill">
            <span className="logo-paw-icon">🐾</span>
            <h1 className="brand-logo-text">PawDerm <span>AI</span></h1>
            {activeRole === 'admin' && (
              <span className="admin-header-badge">Quản trị hệ thống</span>
            )}
            {activeRole === 'doctor' && (
              <span className="admin-header-badge">Cổng bác sĩ thú y</span>
            )}
          </div>
        </div>

        {/* THÔNG TIN TÀI KHOẢN HOẶC NÚT ĐĂNG NHẬP / ĐĂNG KÝ */}
        <div className="header-right">
          {currentUser ? (
            <>
              <div className="user-dropdown-container">
                <div 
                  className="user-profile-badge-clean"
                  onClick={() => setShowUserMenu(!showUserMenu)}
                  title="Nhấn để mở menu tài khoản"
                >
                  <span className="user-avatar-circle">
                    {realRole === 'admin' ? '⚙️' : realRole === 'doctor' ? '🩺' : '🐶'}
                  </span>
                  <span className="user-name-clean">{currentUser.full_name || currentUser.username}</span>
                  <ChevronDown size={14} className="chevron-down-sm" />
                </div>

                {showUserMenu && (
                  <div className="user-dropdown-menu animate-fadeIn">
                    <div className="dropdown-user-info">
                      <strong>{currentUser.full_name || currentUser.username}</strong>
                      <span>{realRole === 'admin' ? 'Quản trị viên' : realRole === 'doctor' ? 'Bác sĩ thú y' : 'Chủ nuôi'}</span>
                      {currentUser.email && !currentUser.email.endsWith('@pawderm.vn') && (
                        <span className="dropdown-user-email">{currentUser.email}</span>
                      )}
                    </div>
                    <hr className="dropdown-divider" />
                    <button id="menu-open-profile" className="dropdown-item-btn" onClick={() => handleOpenProfile('info')}>
                      <UserCog size={14} />
                      <span>Hồ sơ cá nhân</span>
                    </button>
                    <button id="menu-change-password" className="dropdown-item-btn" onClick={() => handleOpenProfile('password')}>
                      <KeyRound size={14} />
                      <span>Đổi mật khẩu</span>
                    </button>
                    <hr className="dropdown-divider" />
                    <button className="dropdown-item-btn text-danger" onClick={handleLogout}>
                      <LogOut size={14} />
                      <span>Đăng xuất</span>
                    </button>
                  </div>
                )}
              </div>

              {/* Chuông thông báo thật (polling 30 giây) */}
              <NotificationBell userId={currentUser.id} role={realRole} />
            </>
          ) : (
            <div className="header-guest-auth-btns">
              <button
                type="button"
                id="btn-header-login"
                className="btn-header-login"
                onClick={() => handleOpenAuth('login')}
              >
                <LogIn size={15} />
                <span>Đăng nhập</span>
              </button>
              <button
                type="button"
                id="btn-header-register"
                className="btn-header-register"
                onClick={() => handleOpenAuth('register')}
              >
                <UserPlus size={15} />
                <span>Đăng ký</span>
              </button>
            </div>
          )}
        </div>
      </header>

      {/* THÔNG BÁO CHẶN TRUY CẬP TRÁI PHÉP ROUTE GUARD */}
      {routeNotice && (
        <div
          role="alert"
          style={{
            background: '#FEF2F2',
            color: '#991B1B',
            borderBottom: '1px solid #FECACA',
            padding: '10px 20px',
            textAlign: 'center',
            fontSize: '13px',
            fontWeight: 600
          }}
        >
          {routeNotice}
        </div>
      )}

      {/* NỘI DUNG TƯƠNG ỨNG TỪNG PHÂN HỆ VAI TRÒ */}
      <main className="app-main-content">
        {activeRole === 'customer' && (
          <CustomerPage currentUser={currentUser} onRequireAuth={handleOpenAuth} />
        )}

        {activeRole === 'doctor' && (
          <DoctorPage currentUser={currentUser} onProfileUpdated={setCurrentUser} />
        )}

        {activeRole === 'admin' && (
          <AdminPage currentUser={currentUser} />
        )}
      </main>

      {/* FOOTER BẢN QUYỀN ĐỒ ÁN */}
      <footer className="app-main-footer">
        <div className="footer-content">
          <span>🐾 PawDerm AI &bull; Hệ thống chẩn đoán da liễu thú cưng và Active Learning &bull; <em>Vì sức khỏe chó mèo</em></span>
        </div>
      </footer>

      {/* MODAL ĐĂNG NHẬP / ĐĂNG KÝ (HIỆN DẠNG POPUP KHI BẤM NÚT) */}
      {authModal.open && (
        <AuthPage
          isModal={true}
          initialTab={authModal.initialTab}
          onClose={() => setAuthModal({ open: false, initialTab: 'login' })}
          onLoginSuccess={handleLoginSuccess}
        />
      )}

      {/* MODAL HỒ SƠ CÁ NHÂN / ĐỔI MẬT KHẨU */}
      {profileModal.open && currentUser && (
        <ProfileModal
          key={profileModal.tab}
          currentUser={currentUser}
          initialTab={profileModal.tab}
          onClose={() => setProfileModal({ open: false, tab: 'info' })}
          onUpdated={handleProfileUpdated}
        />
      )}
    </div>
  );
}
