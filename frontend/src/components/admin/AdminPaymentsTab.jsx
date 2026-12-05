import React, { useState, useEffect } from 'react';
import {
  CreditCard, CheckCircle2, Clock, AlertTriangle,
  RefreshCw, Search, ShieldCheck, Building2, Wallet,
  Calendar, Eye, Printer, X, Download, Trash2, Check
} from 'lucide-react';
import { appointmentService } from '../../services/appointmentService';
import '../../styles/adminPortal.css';
import { formatDateVN } from '../../utils/formatDate';
import { printPaymentReceipt } from '../../utils/printMedicalSlip';

export default function AdminPaymentsTab({ initialStatus = 'all' }) {
  const [data, setData] = useState(null);
  const [loading, setLoading] = useState(false);
  const [statusFilter, setStatusFilter] = useState(initialStatus); // 'all' | 'paid' | 'pending_payment' | 'expired' | 'examined'
  const [dateFilter, setDateFilter] = useState('');
  const [searchTerm, setSearchTerm] = useState('');
  const [actionLoading, setActionLoading] = useState(null);
  const [selectedReceipt, setSelectedReceipt] = useState(null);
  // Xác nhận thủ công: lịch đang xác nhận + lý do
  const [confirmTx, setConfirmTx] = useState(null);
  const [confirmReason, setConfirmReason] = useState('cash');
  const [confirmNote, setConfirmNote] = useState('');
  // Chuyển khoản SePay chưa khớp
  const [unmatched, setUnmatched] = useState([]);
  const [assignTarget, setAssignTarget] = useState({});

  useEffect(() => {
    loadTransactions();
  }, []);

  const loadUnmatched = async () => {
    try {
      const res = await appointmentService.getUnmatchedPayments();
      setUnmatched((res.payments || []).filter(p => p.status === 'unmatched'));
    } catch (e) {
      console.warn('Lỗi tải chuyển khoản chưa khớp:', e);
    }
  };

  const loadTransactions = async () => {
    setLoading(true);
    try {
      const res = await appointmentService.getAdminTransactions();
      setData(res);
      loadUnmatched();
    } catch (e) {
      console.warn('Lỗi tải giao dịch viện:', e);
    } finally {
      setLoading(false);
    }
  };

  const openConfirm = (tx) => {
    setConfirmTx(tx);
    setConfirmReason('cash');
    setConfirmNote('');
  };

  const submitConfirm = async () => {
    const aptId = confirmTx.appointment_id;
    setActionLoading(aptId);
    try {
      const res = await appointmentService.confirmPaymentManual(aptId, confirmReason, confirmNote.trim());
      setConfirmTx(null);
      await loadTransactions();
      alert(`Đã xác nhận thanh toán cho lịch hẹn #${aptId} (${res.appointment?.queue_code || ''}).`);
    } catch (e) {
      alert('Không xác nhận được: ' + e.message);
    } finally {
      setActionLoading(null);
    }
  };

  const handleAssign = async (pay) => {
    const aptId = assignTarget[pay.id] ?? pay.suggested_appointment_id;
    if (!aptId) {
      alert('Hãy chọn lịch hẹn cần gán khoản chuyển khoản này.');
      return;
    }
    if (!window.confirm(`Gán khoản ${Number(pay.amount || 0).toLocaleString('vi-VN')}đ ("${pay.content}") vào lịch #${aptId}?\nHãy chắc chắn đã đối chiếu đúng người chuyển.`)) return;
    setActionLoading(`pay-${pay.id}`);
    try {
      const res = await appointmentService.assignUnmatchedPayment(pay.id, aptId);
      await loadTransactions();
      alert(res.message || 'Đã gán khoản chuyển khoản.');
    } catch (e) {
      alert('Không gán được: ' + e.message);
    } finally {
      setActionLoading(null);
    }
  };

  const handleIgnore = async (pay) => {
    if (!window.confirm(`Bỏ qua khoản ${Number(pay.amount || 0).toLocaleString('vi-VN')}đ ("${pay.content}")? Dùng khi đây không phải tiền khám.`)) return;
    setActionLoading(`pay-${pay.id}`);
    try {
      await appointmentService.ignoreUnmatchedPayment(pay.id);
      await loadUnmatched();
    } catch (e) {
      alert('Lỗi: ' + e.message);
    } finally {
      setActionLoading(null);
    }
  };

  const handleDeleteTransaction = async (aptId) => {
    if (!window.confirm(`Bạn có chắc muốn xóa vĩnh viễn giao dịch lịch hẹn #${aptId}? Thao tác này không thể hoàn tác.`)) return;
    setActionLoading(`del-${aptId}`);
    try {
      await appointmentService.deleteAdminTransaction(aptId);
      await loadTransactions();
    } catch (e) {
      alert('Lỗi xóa giao dịch: ' + e.message);
    } finally {
      setActionLoading(null);
    }
  };

  const handleExportCsv = () => {
    const headers = ['Mã lịch hẹn', 'STT', 'Khách hàng', 'SĐT', 'Thú cưng', 'Ngày khám', 'Ca khám', 'Số tiền (VNĐ)', 'Nội dung CK', 'Trạng thái TT'];
    const csvRows = [headers.join(',')];
    filteredTransactions.forEach((tx) => {
      const statusLabel = tx.payment_status === 'paid' ? 'Đã thanh toán' : tx.payment_status === 'expired' ? 'Hết hạn QR' : 'Chờ khách thanh toán';
      const vals = [
        tx.appointment_id, tx.queue_code || '', tx.owner_name || '', tx.phone || '',
        tx.pet_name || '', formatDateVN(tx.appointment_date), tx.appointment_time || '',
        tx.payment_amount || 200000, tx.payment_memo || '', statusLabel
      ].map((v) => `"${String(v).replace(/"/g, '""')}"`);
      csvRows.push(vals.join(','));
    });
    const blob = new Blob(['\uFEFF' + csvRows.join('\n')], { type: 'text/csv;charset=utf-8;' });
    const url = URL.createObjectURL(blob);
    const a = document.createElement('a');
    a.href = url;
    a.download = `pawderm_vietqr_${new Date().toISOString().slice(0, 10)}.csv`;
    a.click();
    URL.revokeObjectURL(url);
  };

  const handlePrintReceipt = () => {
    printPaymentReceipt(selectedReceipt);
  };

  const transactions = data?.transactions || [];

  const filteredTransactions = transactions.filter((tx) => {
    // 1. Lọc theo trạng thái
    if (statusFilter === 'examined') {
      if (!(tx.status === 'completed' || tx.status === 'confirmed')) return false;
    } else if (statusFilter !== 'all' && tx.payment_status !== statusFilter) {
      return false;
    }
    // 2. Lọc theo ngày khám
    if (dateFilter && tx.appointment_date !== dateFilter) {
      return false;
    }
    // 3. Lọc theo từ khóa tìm kiếm
    if (searchTerm.trim()) {
      const q = searchTerm.toLowerCase().trim();
      const matchId = tx.appointment_id?.toLowerCase().includes(q);
      const matchQueue = tx.queue_code?.toLowerCase().includes(q);
      const matchOwner = tx.owner_name?.toLowerCase().includes(q);
      const matchPhone = tx.phone?.toLowerCase().includes(q);
      const matchPet = tx.pet_name?.toLowerCase().includes(q);
      const matchMemo = tx.payment_memo?.toLowerCase().includes(q);
      return matchId || matchQueue || matchOwner || matchPhone || matchPet || matchMemo;
    }
    return true;
  });

  return (
    <div className="admin-payments-section">
      {/* 1. HEADER & THÔNG TIN CẤU HÌNH CỔNG VIETQR */}
      <div className="flex-between flex-wrap gap-3 mb-4">
        <div>
          <h2 className="adm-pay-flex-row-1">
            <CreditCard size={20} className="adm-pay-text-1" />
            <span>Quản lý giao dịch và doanh thu VietQR</span>
          </h2>
          <p className="adm-pay-text-2">
            Admin xem lại toàn bộ lịch sử thanh toán, doanh thu viện, biên lai điện tử và kiểm soát trạng thái giao dịch theo thời gian thực.
          </p>
        </div>

        <div style={{ display: 'flex', gap: '8px', flexWrap: 'wrap' }}>
          <button
            type="button"
            className="btn-admin-primary"
            onClick={handleExportCsv}
            disabled={filteredTransactions.length === 0}
          >
            <Download size={14} />
            <span>Xuất báo cáo CSV</span>
          </button>
          <button
            type="button"
            className="btn-filter-pill adm-pay-text-3"
            onClick={loadTransactions}
            disabled={loading}
          >
            <RefreshCw size={14} className={loading ? 'spin' : ''} />
            <span>Làm mới</span>
          </button>
        </div>
      </div>

      {/* 2. THẺ TỔNG HỢP CHỈ SỐ DOANH THU & SỐ LƯỢNG */}
      <div className="dashboard-metric-grid mb-4">
        <div className="card metric-box adm-pay-block-1">
          <span className="metric-icon-bg adm-pay-card-box-1"><Wallet size={20} color="#0F766E" /></span>
          <div className="metric-info">
            <span className="metric-title">Tổng doanh thu đã thu</span>
            <strong className="metric-number adm-pay-text-4">
              {(data?.total_revenue || 0).toLocaleString('vi-VN')} VNĐ
            </strong>
            <span className="metric-sub adm-pay-flex-row-2">
              <CheckCircle2 size={12} /> Đã xác nhận thanh toán
            </span>
          </div>
        </div>

        <div className="card metric-box adm-pay-block-2">
          <span className="metric-icon-bg bg-teal-soft"><CheckCircle2 size={20} color="#0F766E" /></span>
          <div className="metric-info">
            <span className="metric-title">Giao dịch đã thanh toán</span>
            <strong className="metric-number text-teal">{data?.paid_count || 0}</strong>
            <span className="metric-sub text-teal">Khớp sao kê ngân hàng</span>
          </div>
        </div>

        <div className="card metric-box adm-pay-block-3">
          <span className="metric-icon-bg bg-warning-soft"><Clock size={20} color="#B45309" /></span>
          <div className="metric-info">
            <span className="metric-title">Chờ khách quét QR</span>
            <strong className="metric-number text-warning">{data?.pending_count || 0}</strong>
            <span className="metric-sub">Giữ chỗ 10 phút / phiên</span>
          </div>
        </div>

        <div className="card metric-box adm-pay-block-4">
          <span className="metric-icon-bg adm-pay-card-box-2"><AlertTriangle size={20} color="#B91C1C" /></span>
          <div className="metric-info">
            <span className="metric-title">Phiên QR hết hạn</span>
            <strong className="metric-number adm-pay-text-5">{data?.expired_count || 0}</strong>
            <span className="metric-sub adm-pay-text-5">Tự động giải phóng chỗ</span>
          </div>
        </div>
      </div>

      {/* 3. KHUNG THÔNG TIN TÀI KHOẢN VIỆN ĐANG NHẬN TIỀN */}
      <div
        className="card mb-4 adm-pay-card-box-3"
      >
        <div className="adm-pay-flex-between-1">
          <div className="adm-pay-flex-row-3">
            <div className="adm-pay-flex-between-2">
              <Building2 size={18} color="#0F172A" />
            </div>
            <div>
              <div className="adm-pay-text-6">
                Tài khoản thụ hưởng bệnh viện: <strong>{data?.bank_info?.bank_id || 'OCB'} ({(data?.bank_info?.bank_id || 'OCB') === 'OCB' ? 'Ngân hàng Phương Đông' : 'Ngân hàng Quân đội'})</strong>
              </div>
              <div className="adm-pay-text-7">
                Số tài khoản: <strong className="adm-pay-text-8">{data?.bank_info?.account_no || '0795477302'}</strong> · Chủ tài khoản: <strong>{data?.bank_info?.account_name || 'BENH VIEN THU Y PAWDERM'}</strong>
              </div>
            </div>
          </div>

          <div className="adm-pay-flex-row-4">
            <ShieldCheck size={15} />
            <span>Cổng VietQR hoạt động 24/7</span>
          </div>
        </div>
      </div>

      {/* 4. THANH TÌM KIẾM VÀ LỌC GIAO DỊCH */}
      <div className="flex-between flex-wrap gap-2 mb-3">
        <div className="adm-pay-flex-row-5">
          <button
            type="button"
            className={`btn-filter-pill ${statusFilter === 'all' ? 'active' : ''}`}
            onClick={() => setStatusFilter('all')}
          >
            Tất cả ({transactions.length})
          </button>
          <button
            type="button"
            className={`btn-filter-pill ${statusFilter === 'paid' ? 'active' : ''} adm-pay-text-9`}
            onClick={() => setStatusFilter('paid')}
          >
            Đã thanh toán ({transactions.filter(t => t.payment_status === 'paid').length})
          </button>
          <button
            type="button"
            className={`btn-filter-pill ${statusFilter === 'pending_payment' ? 'active' : ''}`}
            onClick={() => setStatusFilter('pending_payment')}
          >
            Chờ thanh toán ({transactions.filter(t => t.payment_status === 'pending_payment').length})
          </button>
          <button
            type="button"
            className={`btn-filter-pill ${statusFilter === 'expired' ? 'active' : ''}`}
            onClick={() => setStatusFilter('expired')}
          >
            Hết hạn QR ({transactions.filter(t => t.payment_status === 'expired').length})
          </button>
          <button
            type="button"
            className={`btn-filter-pill ${statusFilter === 'examined' ? 'active' : ''}`}
            onClick={() => setStatusFilter('examined')}
          >
            Đã khám ({transactions.filter(t => t.status === 'completed' || t.status === 'confirmed').length})
          </button>
        </div>

        <div style={{ display: 'flex', gap: '8px', alignItems: 'center', flexWrap: 'wrap' }}>
          <div style={{ display: 'flex', alignItems: 'center', gap: '4px' }}>
            <Calendar size={14} color="#64748B" />
            <input
              type="date"
              className="clean-input-pill"
              value={dateFilter}
              onChange={(e) => setDateFilter(e.target.value)}
              title="Lọc theo ngày hẹn khám"
              style={{ padding: '6px 10px', fontSize: '12.5px' }}
            />
            {dateFilter && (
              <button type="button" className="btn-filter-pill" onClick={() => setDateFilter('')} style={{ padding: '5px 8px' }}>
                <X size={12} />
              </button>
            )}
          </div>

          <div className="adm-pay-block-5">
            <Search size={14} className="adm-pay-pos-layer-1" />
            <input
              type="text"
              className="clean-input-pill adm-pay-text-10"
              placeholder="Tìm mã lịch, SĐT, tên..."
              value={searchTerm}
              onChange={(e) => setSearchTerm(e.target.value)}
            />
          </div>
        </div>
      </div>

      {/* 4b. CHUYỂN KHOẢN SEPAY CHƯA KHỚP: ngoại lệ duy nhất admin cần xử lý tay */}
      {unmatched.length > 0 && (
        <div className="adm-unmatched">
          <div className="adm-unmatched-head">
            <AlertTriangle size={16} />
            <strong>Chuyển khoản chưa khớp ({unmatched.length})</strong>
            <span>Tiền đã vào tài khoản nhưng hệ thống không tự ghép được vào lịch hẹn. Đối chiếu rồi gán vào đúng lịch hoặc bỏ qua.</span>
          </div>
          <table className="adm-unmatched-table">
            <thead>
              <tr><th>Thời gian</th><th>Số tiền</th><th>Nội dung chuyển khoản</th><th>Lý do chưa khớp</th><th>Gán vào lịch hẹn</th><th></th></tr>
            </thead>
            <tbody>
              {unmatched.map((pay) => {
                const options = transactions.filter(tx => tx.payment_status !== 'paid');
                const value = assignTarget[pay.id] ?? pay.suggested_appointment_id ?? '';
                const busy = actionLoading === `pay-${pay.id}`;
                return (
                  <tr key={pay.id}>
                    <td className="adm-nowrap">{pay.transaction_date || (pay.created_at ? new Date(pay.created_at).toLocaleString('vi-VN') : '—')}</td>
                    <td className="adm-nowrap"><strong>{Number(pay.amount || 0).toLocaleString('vi-VN')}đ</strong></td>
                    <td>{pay.content || '—'}{pay.reference_code ? <div className="adm-unmatched-ref">Mã GD: {pay.reference_code}</div> : null}</td>
                    <td className="adm-unmatched-reason">{pay.reason}</td>
                    <td>
                      <select className="custom-select adm-unmatched-select" value={value}
                        onChange={(e) => setAssignTarget(t => ({ ...t, [pay.id]: e.target.value }))}>
                        <option value="">— Chọn lịch hẹn —</option>
                        {options.map(tx => (
                          <option key={tx.appointment_id} value={tx.appointment_id}>
                            #{tx.appointment_id} · {tx.owner_name} · {tx.pet_name} · {(tx.payment_amount || 0).toLocaleString('vi-VN')}đ{tx.payment_status === 'expired' ? ' · hết hạn' : ''}
                          </option>
                        ))}
                      </select>
                    </td>
                    <td className="adm-nowrap">
                      <button type="button" className="btn-admin-confirm" disabled={busy} onClick={() => handleAssign(pay)}>
                        <Check size={12} /> <span>{busy ? '...' : 'Gán'}</span>
                      </button>{' '}
                      <button type="button" className="btn-filter-pill" disabled={busy} onClick={() => handleIgnore(pay)}>
                        Bỏ qua
                      </button>
                    </td>
                  </tr>
                );
              })}
            </tbody>
          </table>
        </div>
      )}

      {/* 5. BẢNG DANH SÁCH GIAO DỊCH */}
      <div className="card table-card adm-pay-card-box-4">
        {loading ? (
          <div className="text-center p-4">
            <div className="donut-spinner mx-auto mb-2" />
            <p className="adm-pay-text-11">Đang tải danh sách giao dịch...</p>
          </div>
        ) : filteredTransactions.length === 0 ? (
          <div className="text-center p-4">
            <div className="adm-pay-text-12">💳🧾</div>
            <h4 className="adm-pay-text-13">Không có giao dịch nào</h4>
            <p className="adm-pay-text-14">
              Không tìm thấy giao dịch nào phù hợp với bộ lọc hiện tại.
            </p>
          </div>
        ) : (
          <div className="table-responsive">
            <table className="custom-table adm-pay-text-15">
              <thead>
                <tr className="adm-pay-card-box-5">
                  <th className="adm-pay-block-6">Mã lịch và STT</th>
                  <th className="adm-pay-block-6">Khách hàng</th>
                  <th className="adm-pay-block-6">Thú cưng và dịch vụ</th>
                  <th className="adm-pay-block-6">Lịch hẹn</th>
                  <th className="adm-pay-block-6">Số tiền</th>
                  <th className="adm-pay-block-6">Trạng thái</th>
                  <th className="adm-pay-block-7">Thao tác</th>
                </tr>
              </thead>
              <tbody>
                {filteredTransactions.map((tx) => (
                  <tr key={tx.appointment_id} className="adm-pay-block-8">
                    <td className="adm-pay-block-6 adm-nowrap">
                      <strong className="adm-pay-text-8">#{tx.appointment_id}</strong>
                      {tx.queue_code && (
                        <div className="adm-pay-block-9" style={{ marginTop: '3px' }}>
                          <span className="adm-pay-card-box-6">{tx.queue_code}</span>
                        </div>
                      )}
                    </td>
                    <td className="adm-pay-block-6 adm-nowrap">
                      <div className="adm-pay-text-16">{tx.owner_name}</div>
                      <div className="adm-pay-text-17">{tx.phone}</div>
                    </td>
                    <td className="adm-pay-block-6" style={{ maxWidth: '195px' }}>
                      <div><strong>{tx.pet_name}</strong></div>
                      <div className="adm-pay-text-18">{tx.service_title}</div>
                      {tx.ai_disease_name && (
                        <div className="adm-pay-text-19">
                          AI: {tx.ai_disease_name} ({tx.ai_confidence || 0}%)
                        </div>
                      )}
                    </td>
                    <td className="adm-pay-block-6 adm-nowrap">
                      <div style={{ fontWeight: 600 }}>{formatDateVN(tx.appointment_date)}</div>
                      <div className="adm-pay-text-17">{tx.appointment_time}</div>
                    </td>
                    <td className="adm-pay-block-6 adm-nowrap">
                      <strong className="adm-pay-text-20">
                        {(tx.payment_amount || 200000).toLocaleString('vi-VN')} đ
                      </strong>
                    </td>
                    <td className="adm-pay-block-6 adm-nowrap">
                      <div>
                        {tx.payment_status === 'paid' ? (
                          <span className="adm-status-badge paid">
                            <CheckCircle2 size={12} /> Đã thanh toán
                          </span>
                        ) : tx.payment_status === 'expired' ? (
                          <span className="adm-status-badge expired">
                            <AlertTriangle size={12} /> Hết hạn QR
                          </span>
                        ) : (
                          <span className="adm-status-badge pending">
                            <Clock size={12} /> Chờ thanh toán
                          </span>
                        )}
                      </div>
                      {(tx.status === 'completed' || tx.status === 'in_progress' || tx.payment_status === 'paid') && (
                        <div className="adm-pay-text-21" style={{ marginTop: '4px' }}>
                          {tx.status === 'completed' ? 'Đã khám và kê đơn' : tx.status === 'in_progress' ? 'Bác sĩ đang khám' : 'Đang chờ gọi số'}
                        </div>
                      )}
                    </td>
                    <td className="adm-pay-block-7">
                      <div className="adm-pay-flex-between-3">
                        <button
                          type="button"
                          onClick={() => setSelectedReceipt(tx)}
                          className="btn-filter-pill adm-pay-flex-row-7"
                          title="Xem chi tiết biên lai hóa đơn"
                        >
                          <Eye size={12} />
                          <span>Biên lai</span>
                        </button>

                        {tx.payment_status !== 'paid' && (
                          <button
                            type="button"
                            onClick={() => openConfirm(tx)}
                            disabled={actionLoading === tx.appointment_id}
                            className="btn-admin-confirm"
                            title={tx.status === 'cancelled'
                              ? 'Xác nhận thủ công và mở lại lịch (nếu ca còn chỗ)'
                              : 'Xác nhận thủ công khi SePay không tự ghi nhận được'}
                          >
                            <Check size={12} />
                            <span>{actionLoading === tx.appointment_id ? '...' : 'Xác nhận'}</span>
                          </button>
                        )}

                        {tx.payment_status !== 'paid' && (
                          <button
                            type="button"
                            onClick={() => handleDeleteTransaction(tx.appointment_id)}
                            disabled={actionLoading === `del-${tx.appointment_id}`}
                            className="btn-admin-delete"
                            title="Xóa lịch chưa thanh toán / hết hạn QR (lịch đã thu tiền không được xóa)"
                          >
                            <Trash2 size={12} />
                            <span>{actionLoading === `del-${tx.appointment_id}` ? '...' : 'Xóa'}</span>
                          </button>
                        )}
                      </div>
                    </td>
                  </tr>
                ))}
              </tbody>
            </table>
          </div>
        )}
      </div>

      {/* ===================== MODAL XÁC NHẬN THANH TOÁN THỦ CÔNG ===================== */}
      {confirmTx && (
        <div className="modal-overlay adm-pay-flex-between-4" onClick={(e) => { if (e.target === e.currentTarget) setConfirmTx(null); }}>
          <div className="modal-content animate-scaleUp adm-confirm-modal">
            <h3>Xác nhận thanh toán thủ công</h3>
            <p className="adm-confirm-sub">
              Lịch <strong>#{confirmTx.appointment_id}</strong> · {confirmTx.owner_name} · {confirmTx.pet_name} ·{' '}
              <strong>{(confirmTx.payment_amount || 0).toLocaleString('vi-VN')}đ</strong>
            </p>
            <p className="adm-confirm-warn">
              Chỉ dùng khi SePay không tự ghi nhận được. Bình thường khách chuyển khoản đúng nội dung thì hệ thống tự xác nhận trong vài giây.
              {confirmTx.status === 'cancelled' && ' Lịch này đã hết hạn QR: xác nhận sẽ mở lại lịch và cấp số thứ tự mới nếu ca còn chỗ.'}
            </p>
            <div className="adm-confirm-reasons">
              {[
                ['cash', 'Khách trả tiền mặt tại quầy'],
                ['wrong_memo', 'Khách chuyển khoản sai nội dung (đã đối chiếu sao kê ngân hàng)'],
                ['not_received', 'Chuyển khoản đúng nhưng SePay chưa ghi nhận (đã đối chiếu sao kê)']
              ].map(([key, label]) => (
                <label key={key} className={confirmReason === key ? 'on' : ''}>
                  <input type="radio" name="confirm-reason" checked={confirmReason === key} onChange={() => setConfirmReason(key)} />
                  <span>{label}</span>
                </label>
              ))}
            </div>
            <input className="custom-input" placeholder="Ghi chú (không bắt buộc), ví dụ: mã giao dịch ngân hàng"
              value={confirmNote} maxLength={120} onChange={(e) => setConfirmNote(e.target.value)} />
            <div className="adm-confirm-actions">
              <button type="button" className="btn-filter-pill" onClick={() => setConfirmTx(null)}>Hủy</button>
              <button type="button" className="btn-primary-gradient" disabled={actionLoading === confirmTx.appointment_id} onClick={submitConfirm}>
                {actionLoading === confirmTx.appointment_id ? 'Đang xác nhận...' : 'Xác nhận đã thu tiền'}
              </button>
            </div>
          </div>
        </div>
      )}

      {/* ===================== MODAL BIÊN LAI / HÓA ĐƠN ĐIỆN TỬ ===================== */}
      {selectedReceipt && (
        <div
          className="modal-overlay adm-pay-flex-between-4"
         
          onClick={(e) => {
            if (e.target === e.currentTarget) setSelectedReceipt(null);
          }}
        >
          <div
            className="modal-content animate-scaleUp adm-pay-card-box-11"
          >
            {/* NÚT ĐÓNG */}
            <button
              onClick={() => setSelectedReceipt(null)}
              className="adm-pay-flex-between-5"
            >
              <X size={16} />
            </button>

            {/* HEADER BIÊN LAI */}
            <div className="adm-pay-block-10">
              <div className="adm-pay-text-22">🏥🐾</div>
              <h3 className="adm-pay-text-23">
                BỆNH VIỆN THÚ Y PAWDERM
              </h3>
              <p className="adm-pay-text-24">
                1A Lê Thị Xuyến, quận Thanh Khuê, Đà Nẵng · Hotline: 0795477302
              </p>
              <div
                className="adm-pay-card-box-12"
              >
                PHIẾU THU TIỀN DỊCH VỤ KHÁM CHỮA BỆNH
              </div>
            </div>

            {/* THÔNG TIN CHI TIẾT */}
            <div className="adm-pay-flex-row-8">
              <div className="adm-pay-flex-between-6">
                <span className="adm-pay-text-25">Mã lịch hẹn / Số thứ tự:</span>
                <strong className="adm-pay-text-8">
                  #{selectedReceipt.appointment_id} {selectedReceipt.queue_code ? `(${selectedReceipt.queue_code})` : ''}
                </strong>
              </div>
              {selectedReceipt.doctor_name && (
                <div className="adm-pay-flex-between-6">
                  <span className="adm-pay-text-25">Bác sĩ phụ trách:</span>
                  <strong>{selectedReceipt.doctor_name}</strong>
                </div>
              )}
              <div className="adm-pay-flex-between-6">
                <span className="adm-pay-text-25">Khách hàng:</span>
                <strong>{selectedReceipt.owner_name}</strong>
              </div>
              <div className="adm-pay-flex-between-6">
                <span className="adm-pay-text-25">Số điện thoại:</span>
                <span>{selectedReceipt.phone}</span>
              </div>
              <div className="adm-pay-flex-between-6">
                <span className="adm-pay-text-25">Bệnh nhân thú cưng:</span>
                <strong>{selectedReceipt.pet_name}</strong>
              </div>
              <div className="adm-pay-flex-between-6">
                <span className="adm-pay-text-25">Dịch vụ khám:</span>
                <strong className="adm-pay-text-26">
                  {selectedReceipt.service_title}
                </strong>
              </div>
              <div className="adm-pay-flex-between-6">
                <span className="adm-pay-text-25">Thời gian hẹn khám:</span>
                <span>{selectedReceipt.appointment_time} · {formatDateVN(selectedReceipt.appointment_date)}</span>
              </div>
              <div className="adm-pay-flex-between-6">
                <span className="adm-pay-text-25">Phương thức:</span>
                <span>{selectedReceipt.payment_method || 'VietQR Napas247 Online'}</span>
              </div>
              <div className="adm-pay-flex-between-6">
                <span className="adm-pay-text-25">Nội dung chuyển khoản:</span>
                <code className="adm-pay-card-box-13">
                  {selectedReceipt.payment_memo}
                </code>
              </div>
              <div className="adm-pay-flex-between-7">
                <span className="adm-pay-text-25">Thời gian thanh toán:</span>
                <span>{selectedReceipt.paid_at ? new Date(selectedReceipt.paid_at).toLocaleString('vi-VN') : 'Đang chờ thanh toán'}</span>
              </div>
            </div>

            {/* TỔNG TIỀN VÀ CON DẤU */}
            <div
              className="adm-pay-flex-between-8" 
            >
              <div>
                <div className="adm-pay-text-17">TỔNG SỐ TIỀN THU:</div>
                <div className="adm-pay-text-27" >
                  {(selectedReceipt.payment_amount || 200000).toLocaleString('vi-VN')} VNĐ
                </div>
              </div>

              {/* DẤU MỘC ĐIỆN TỬ */}
              <div
                className="adm-pay-card-box-14" 
              >
                {selectedReceipt.payment_status === 'paid' ? '✓ ĐÃ THU TIỀN' : '⏳ CHỜ THANH TOÁN'}
              </div>
            </div>

            {/* NÚT THAO TÁC BIÊN LAI */}
            <div className="adm-pay-flex-row-9">
              <button
                type="button"
                onClick={handlePrintReceipt}
                className="btn-primary-gradient adm-pay-flex-between-9"
              >
                <Printer size={15} />
                <span>In biên lai</span>
              </button>
              <button
                type="button"
                onClick={() => setSelectedReceipt(null)}
                className="btn-filter-pill adm-pay-text-28"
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
