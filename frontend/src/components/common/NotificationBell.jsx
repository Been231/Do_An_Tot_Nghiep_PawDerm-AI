import React, { useCallback, useEffect, useRef, useState } from 'react';
import { Bell, CheckCircle2, AlertTriangle, Info, CheckCheck, X } from 'lucide-react';
import { notificationService } from '../../services/notificationService';

const POLL_INTERVAL_MS = 30000;
// Khách hàng đang chờ gọi số cần nhận thông báo nhanh hơn
const CUSTOMER_POLL_INTERVAL_MS = 10000;
// Thông báo "đến lượt khám" còn hiện nổi nếu được gọi trong vòng 15 phút
const POPUP_FRESH_MS = 15 * 60 * 1000;

const TYPE_ICON = {
  success: <CheckCircle2 size={16} />,
  warning: <AlertTriangle size={16} />,
  info: <Info size={16} />
};

function timeAgo(iso) {
  if (!iso) return '';
  const diff = Math.max(0, (Date.now() - new Date(iso).getTime()) / 1000);
  if (diff < 60) return 'Vừa xong';
  if (diff < 3600) return `${Math.floor(diff / 60)} phút trước`;
  if (diff < 86400) return `${Math.floor(diff / 3600)} giờ trước`;
  if (diff < 86400 * 30) return `${Math.floor(diff / 86400)} ngày trước`;
  return new Date(iso).toLocaleDateString('vi-VN');
}

/**
 * Chuông thông báo: polling 30 giây, lưu danh sách đã đọc trong localStorage theo từng user.
 */
export default function NotificationBell({ userId, role }) {
  const storageKey = `pawderm_read_notifs_${userId}_${role}`;
  const [items, setItems] = useState([]);
  const [open, setOpen] = useState(false);
  const [readIds, setReadIds] = useState(() => {
    try {
      return new Set(JSON.parse(localStorage.getItem(storageKey) || '[]'));
    } catch {
      return new Set();
    }
  });
  const wrapperRef = useRef(null);
  const seenIdsRef = useRef(null); // id đã thấy ở lần tải trước (null = chưa tải lần nào)
  const [popup, setPopup] = useState(null);

  const load = useCallback(async () => {
    const list = await notificationService.getNotifications(userId, role);
    setItems(list);

    // Hiện thẻ nổi cho thông báo MỚI chưa đọc (VD: bác sĩ vừa gọi số vào khám)
    const firstLoad = seenIdsRef.current === null;
    const seen = seenIdsRef.current || new Set();
    const fresh = list.find((n) => {
      if (seen.has(n.id) || readIds.has(n.id)) return false;
      if (!firstLoad) return true;
      // Lần tải đầu: chỉ nhắc lại lượt gọi vào khám còn mới
      return n.kind === 'called' && Date.now() - new Date(n.created_at).getTime() < POPUP_FRESH_MS;
    });
    if (fresh) setPopup(fresh);
    seenIdsRef.current = new Set(list.map((n) => n.id));
  }, [userId, role, readIds]);

  const loadRef = useRef(load);
  useEffect(() => { loadRef.current = load; }, [load]);

  useEffect(() => {
    seenIdsRef.current = null;
    loadRef.current();
    const timer = setInterval(() => loadRef.current(), role === 'customer' ? CUSTOMER_POLL_INTERVAL_MS : POLL_INTERVAL_MS);
    return () => clearInterval(timer);
  }, [userId, role]);

  // Thẻ nổi tự ẩn sau 15 giây; lượt gọi vào khám và kết quả khám giữ đến khi bấm đóng
  useEffect(() => {
    if (!popup || popup.kind === 'called' || popup.kind === 'completed') return undefined;
    const t = setTimeout(() => setPopup(null), 15000);
    return () => clearTimeout(t);
  }, [popup]);

  // Đóng khi click ra ngoài
  useEffect(() => {
    const handler = (e) => {
      if (wrapperRef.current && !wrapperRef.current.contains(e.target)) setOpen(false);
    };
    document.addEventListener('mousedown', handler);
    return () => document.removeEventListener('mousedown', handler);
  }, []);

  const persistRead = (set) => {
    setReadIds(new Set(set));
    // Giữ tối đa 200 id gần nhất
    localStorage.setItem(storageKey, JSON.stringify([...set].slice(-200)));
  };

  const markRead = (id) => {
    if (readIds.has(id)) return;
    const next = new Set(readIds);
    next.add(id);
    persistRead(next);
  };

  const markAllRead = () => {
    const next = new Set(readIds);
    items.forEach((n) => next.add(n.id));
    persistRead(next);
  };

  const unreadCount = items.filter((n) => !readIds.has(n.id)).length;

  const closePopup = () => {
    if (popup) markRead(popup.id);
    setPopup(null);
  };

  return (
    <div className="notif-wrapper" ref={wrapperRef}>
      <button
        type="button"
        id="btn-notification-bell"
        className={`btn-notification-bell ${unreadCount ? 'has-unread' : ''}`}
        title="Thông báo"
        aria-label={`Thông báo (${unreadCount} chưa đọc)`}
        onClick={() => setOpen((v) => !v)}
      >
        <Bell size={19} />
        {unreadCount > 0 && (
          <span className="notification-count-badge">{unreadCount > 9 ? '9+' : unreadCount}</span>
        )}
      </button>

      {popup && (
        <div className={`notif-popup ${popup.kind === 'called' ? 'called' : popup.type}`} role="alert">
          <span className={`notif-icon ${popup.type}`}>{TYPE_ICON[popup.type] || TYPE_ICON.info}</span>
          <div className="notif-popup-body">
            <strong>{popup.title}</strong>
            <span>{popup.message}</span>
          </div>
          <button type="button" className="notif-popup-close" onClick={closePopup} aria-label="Đóng thông báo">
            <X size={16} />
          </button>
        </div>
      )}

      {open && (
        <div className="notif-panel animate-fadeIn" role="dialog" aria-label="Danh sách thông báo">
          <div className="notif-panel-header">
            <strong>Thông báo</strong>
            {unreadCount > 0 && (
              <button type="button" className="notif-mark-all" onClick={markAllRead}>
                <CheckCheck size={14} /> Đánh dấu đã đọc
              </button>
            )}
          </div>

          <div className="notif-list">
            {items.length === 0 ? (
              <div className="notif-empty">
                <Bell size={28} />
                <span>Chưa có thông báo nào</span>
              </div>
            ) : (
              items.map((n) => (
                <button
                  type="button"
                  key={n.id}
                  className={`notif-item ${readIds.has(n.id) ? '' : 'unread'}`}
                  onClick={() => markRead(n.id)}
                >
                  <span className={`notif-icon ${n.type}`}>{TYPE_ICON[n.type] || TYPE_ICON.info}</span>
                  <span className="notif-body">
                    <span className="notif-title">{n.title}</span>
                    <span className="notif-message">{n.message}</span>
                    <span className="notif-time">{timeAgo(n.created_at)}</span>
                  </span>
                  {!readIds.has(n.id) && <span className="notif-unread-dot" />}
                </button>
              ))
            )}
          </div>
        </div>
      )}
    </div>
  );
}
