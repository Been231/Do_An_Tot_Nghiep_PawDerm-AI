import React from 'react';
import { RefreshCw, Users, ScanSearch, Stethoscope, Target, CalendarCheck, ClipboardCheck, Wallet } from 'lucide-react';
import '../../styles/adminPortal.css';

export default function AdminDashboardTab({ metrics, onRefresh, loading, onNavigate }) {
  // Thẻ thống kê bấm được: mở đúng tab quản trị kèm bộ lọc tương ứng
  const link = (tab, filter, hint) => (onNavigate ? {
    role: 'button',
    tabIndex: 0,
    title: hint,
    onClick: () => onNavigate(tab, filter),
    onKeyDown: (e) => { if (e.key === 'Enter' || e.key === ' ') { e.preventDefault(); onNavigate(tab, filter); } }
  } : {});
  const totalUsers = metrics?.total_users ?? 0;
  const totalCustomers = metrics?.total_customers ?? 0;
  const totalDoctors = metrics?.total_doctors ?? 0;
  const totalDiagnoses = metrics?.total_diagnoses ?? 0;
  const reviewedDiagnoses = metrics?.reviewed_diagnoses ?? 0;
  const agreedSamples = metrics?.agreed_samples ?? 0;
  const retrainReady = metrics?.retrain_ready_samples ?? 0;

  const totalAppointments = metrics?.total_appointments ?? 0;
  const paidAppointments = metrics?.paid_appointments ?? 0;
  const completedAppointments = metrics?.completed_appointments ?? 0;
  const totalRevenue = metrics?.total_revenue ?? 0;

  const weeklyTrends = metrics?.weekly_trends || [];
  const maxScans = Math.max(...weeklyTrends.map(w => w.scans || 0), 10);

  return (
    <div className="admin-dashboard-section">
      {/* HEADER DASHBOARD & NÚT ĐỒNG BỘ */}
      <div className="flex-between flex-wrap gap-2 mb-4">
        <div>
          <h2 className="adm-db-text-1">
            Tổng quan thống kê hệ thống
          </h2>
          <p className="adm-db-text-2">
            Số liệu thời gian thực đồng bộ từ cơ sở dữ liệu Supabase, hàng đợi Bác sĩ và cổng thanh toán VietQR.
          </p>
        </div>

        {onRefresh && (
          <button
            type="button"
            className="btn-filter-pill adm-db-text-3"
            onClick={onRefresh}
            disabled={loading}
          >
            <RefreshCw size={14} className={loading ? 'spin' : ''} />
            <span>Đồng bộ dữ liệu</span>
          </button>
        )}
      </div>

      {/* HÀNG 1: CHỈ SỐ CỐT LÕI AI & NGƯỜI DÙNG */}
      <div className="dashboard-metric-grid mb-3">
        <div className="card metric-box metric-link" {...link('users', 'all', 'Xem danh sách tài khoản')}>
          <span className="metric-icon-bg bg-primary-soft"><Users size={20} color="#1D4ED8" /></span>
          <div className="metric-info">
            <span className="metric-title">Tổng tài khoản</span>
            <strong className="metric-number">{totalUsers}</strong>
            <span className="metric-sub text-success">
              {totalCustomers} Khách hàng · {totalDoctors} Bác sĩ
            </span>
          </div>
        </div>

        <div className="card metric-box metric-link" {...link('dataset', 'all', 'Xem kho ảnh chẩn đoán AI')}>
          <span className="metric-icon-bg bg-orange-soft"><ScanSearch size={20} color="#C2410C" /></span>
          <div className="metric-info">
            <span className="metric-title">Tổng ca chẩn đoán AI</span>
            <strong className="metric-number">{totalDiagnoses}</strong>
            <span className="metric-sub text-primary">
              Đã thẩm định: {reviewedDiagnoses} ca ({agreedSamples} đồng thuận)
            </span>
          </div>
        </div>

        <div className="card metric-box metric-link" {...link('users', 'doctor', 'Xem danh sách bác sĩ')}>
          <span className="metric-icon-bg bg-teal-soft"><Stethoscope size={20} color="#0F766E" /></span>
          <div className="metric-info">
            <span className="metric-title">Bác sĩ chuyên khoa</span>
            <strong className="metric-number">{totalDoctors}</strong>
            <span className="metric-sub text-teal">
              Đang trực hội chẩn da liễu
            </span>
          </div>
        </div>

        <div className="card metric-box metric-link" {...link('dataset', 'corrected', 'Xem các ca bác sĩ đính chính nhãn')}>
          <span className="metric-icon-bg bg-warning-soft"><Target size={20} color="#B45309" /></span>
          <div className="metric-info">
            <span className="metric-title">Mẫu khó chờ Retrain</span>
            <strong className="metric-number text-warning">{retrainReady}</strong>
            <span className="metric-sub">
              Ca Bác sĩ đính chính nhãn (Hard Samples)
            </span>
          </div>
        </div>
      </div>

      {/* HÀNG 2: CHỈ SỐ LỊCH HẸN KHÁM VIỆN & DOANH THU VIETQR */}
      <div className="dashboard-metric-grid mb-4">
        <div className="card metric-box metric-link adm-db-block-1" {...link('payments', 'all', 'Xem tất cả lịch hẹn và giao dịch')}>
          <span className="metric-icon-bg bg-teal-soft"><CalendarCheck size={20} color="#0F766E" /></span>
          <div className="metric-info">
            <span className="metric-title">Tổng lịch hẹn khám</span>
            <strong className="metric-number text-teal">{totalAppointments}</strong>
            <span className="metric-sub text-teal">
              Đã cấp số thứ tự: {paidAppointments} ca
            </span>
          </div>
        </div>

        <div className="card metric-box metric-link adm-db-block-2" {...link('payments', 'examined', 'Xem các ca đã khám')}>
          <span className="metric-icon-bg bg-primary-soft"><ClipboardCheck size={20} color="#1D4ED8" /></span>
          <div className="metric-info">
            <span className="metric-title">Ca đã khám và kê đơn</span>
            <strong className="metric-number adm-db-text-4">{completedAppointments}</strong>
            <span className="metric-sub adm-db-text-4">
              Bác sĩ hoàn tất bệnh án
            </span>
          </div>
        </div>

        <div className="card metric-box metric-link adm-db-block-3" {...link('payments', 'paid', 'Xem các giao dịch đã thanh toán')}>
          <span className="metric-icon-bg adm-db-card-box-1"><Wallet size={20} color="#0F766E" /></span>
          <div className="metric-info">
            <span className="metric-title">Tổng doanh thu VietQR</span>
            <strong className="metric-number adm-db-text-5">
              {totalRevenue.toLocaleString('vi-VN')} VNĐ
            </strong>
            <span className="metric-sub adm-db-text-5">
              Thu từ {paidAppointments} giao dịch đặt lịch khám đã thanh toán
            </span>
          </div>
        </div>
      </div>

      <div className="admin-charts-grid">
        {/* TOP BỆNH NGOÀI DA NHIỀU NHẤT */}
        <div className="card chart-card">
          <div className="card-header">
            <h3>Phân bổ nhóm bệnh da liễu</h3>
            <p className="card-subtitle">
              Thống kê trực tiếp trên tổng số {totalDiagnoses} ca chẩn đoán trong cơ sở dữ liệu
            </p>
          </div>

          <div className="disease-stats-list mt-3">
            {metrics?.top_diseases?.map((d, i) => (
              <div key={i} className="disease-stat-item">
                <div className="flex-between mb-1">
                  <strong>{d.name}</strong>
                  <span>{d.count} ca ({d.percent}%)</span>
                </div>
                <div className="progress-track">
                  <div 
                    className="progress-fill"
                    style={{ 
                      width: `${Math.min(d.percent, 100)}%`,
                      backgroundColor: i === 0 ? '#0284c7' : i === 1 ? '#f59e0b' : i === 2 ? '#0d9488' : '#8b5cf6'
                    }}
                  ></div>
                </div>
              </div>
            ))}
          </div>
        </div>

        {/* LƯỢT CHẨN ĐOÁN TRONG TUẦN */}
        <div className="card chart-card">
          <div className="card-header">
            <h3>Lượt chẩn đoán theo ngày trong tuần</h3>
            <p className="card-subtitle">Số lượng ảnh quét biểu bì theo các ngày trong tuần</p>
          </div>

          <div className="weekly-bars-container mt-4">
            {weeklyTrends.map((item, idx) => {
              const barHeight = item.scans > 0 ? Math.max((item.scans / maxScans) * 100, 12) : 6;
              return (
                <div key={idx} className="weekly-bar-column">
                  <div className="bar-wrapper">
                    <div 
                      className="bar-fill"
                      style={{ height: `${barHeight}%`, opacity: item.scans > 0 ? 1 : 0.35 }}
                      title={`${item.scans} lượt quét`}
                    >
                      <span className="bar-value">{item.scans}</span>
                    </div>
                  </div>
                  <span className="bar-label">{item.day}</span>
                </div>
              );
            })}
          </div>
        </div>
      </div>
    </div>
  );
}
