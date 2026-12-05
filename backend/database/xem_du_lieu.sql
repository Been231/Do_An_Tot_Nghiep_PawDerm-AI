-- =============================================================================
-- PawDerm AI - CÂU LỆNH XEM DỮ LIỆU (CHỈ ĐỌC) CHO SUPABASE SQL EDITOR
-- =============================================================================
-- Tất cả đều là SELECT: KHÔNG thêm / sửa / xóa dữ liệu, chạy bao nhiêu lần cũng an toàn.
--
-- CÁCH DÙNG: Supabase Dashboard -> SQL Editor -> New query -> dán file này.
--   * Bôi đen MỘT câu lệnh (từ SELECT tới dấu ;) rồi bấm Run (Ctrl + Enter)
--     -> chỉ chạy câu đó và hiện bảng kết quả bên dưới.
--   * Nếu bấm Run mà không bôi đen, Supabase chạy hết và CHỈ hiện kết quả câu cuối cùng.
--
-- Mật khẩu (cột password) KHÔNG bao giờ được hiển thị: chỉ cho biết đã băm bcrypt hay chưa.
-- =============================================================================


-- =============================================================================
-- PHẦN 1. TỔNG QUAN CƠ SỞ DỮ LIỆU
-- =============================================================================

-- 1.1 Danh sách 5 bảng, số dòng dữ liệu và trạng thái bảo mật RLS
SELECT 'users'             AS bang, 'Tài khoản (khách hàng, bác sĩ, admin)' AS mo_ta, COUNT(*) AS so_dong FROM public.users
UNION ALL SELECT 'pets',              'Hồ sơ thú cưng',                        COUNT(*) FROM public.pets
UNION ALL SELECT 'diagnosis_records', 'Bệnh án chẩn đoán AI',                  COUNT(*) FROM public.diagnosis_records
UNION ALL SELECT 'appointments',      'Lịch hẹn khám & thanh toán VietQR',     COUNT(*) FROM public.appointments
UNION ALL SELECT 'diseases',          'Từ điển 4 bệnh da liễu',                COUNT(*) FROM public.diseases;

-- 1.2 Bảng nào đã bật RLS (Row Level Security): phải là true cả 5 bảng
SELECT tablename AS bang, rowsecurity AS da_bat_rls
FROM pg_tables
WHERE schemaname = 'public'
  AND tablename IN ('users', 'pets', 'diseases', 'diagnosis_records', 'appointments')
ORDER BY tablename;

-- 1.3 Cấu trúc các bảng: tên cột, kiểu dữ liệu, có bắt buộc hay không, giá trị mặc định
SELECT table_name AS bang, ordinal_position AS stt, column_name AS cot,
       data_type AS kieu_du_lieu, is_nullable AS cho_phep_rong, column_default AS mac_dinh
FROM information_schema.columns
WHERE table_schema = 'public'
  AND table_name IN ('users', 'pets', 'diseases', 'diagnosis_records', 'appointments')
ORDER BY table_name, ordinal_position;

-- 1.4 Khóa chính & khóa ngoại (quan hệ giữa các bảng)
SELECT tc.table_name AS bang, tc.constraint_type AS loai_khoa, kcu.column_name AS cot,
       ccu.table_name AS tham_chieu_bang, ccu.column_name AS tham_chieu_cot
FROM information_schema.table_constraints tc
JOIN information_schema.key_column_usage kcu
  ON tc.constraint_name = kcu.constraint_name AND tc.table_schema = kcu.table_schema
LEFT JOIN information_schema.constraint_column_usage ccu
  ON tc.constraint_name = ccu.constraint_name AND tc.constraint_type = 'FOREIGN KEY'
WHERE tc.table_schema = 'public'
  AND tc.constraint_type IN ('PRIMARY KEY', 'FOREIGN KEY', 'UNIQUE')
  AND tc.table_name IN ('users', 'pets', 'diseases', 'diagnosis_records', 'appointments')
ORDER BY tc.table_name, tc.constraint_type;


-- =============================================================================
-- PHẦN 2. BẢNG USERS (TÀI KHOẢN)
-- =============================================================================

-- 2.1 Danh sách tài khoản (ẩn mật khẩu, chỉ cho biết đã mã hóa bcrypt chưa)
SELECT username, full_name, email, phone, role AS vai_tro, status AS trang_thai,
       CASE WHEN password LIKE '$2%' THEN 'Đã mã hóa bcrypt' ELSE 'CHƯA mã hóa' END AS mat_khau,
       specialty AS chuyen_khoa, clinic_name AS noi_cong_tac,
       to_char(created_at AT TIME ZONE 'Asia/Ho_Chi_Minh', 'DD/MM/YYYY HH24:MI') AS ngay_tao
FROM public.users
ORDER BY created_at DESC;

-- 2.2 Số tài khoản theo vai trò và trạng thái
SELECT role AS vai_tro, status AS trang_thai, COUNT(*) AS so_tai_khoan
FROM public.users
GROUP BY role, status
ORDER BY role, status;


-- =============================================================================
-- PHẦN 3. BẢNG PETS (THÚ CƯNG) - LIÊN KẾT VỚI USERS
-- =============================================================================

-- 3.1 Thú cưng kèm tên chủ nuôi (JOIN users)
SELECT p.name AS ten_thu_cung, p.species AS loai, p.breed AS giong, p.age AS tuoi, p.weight AS can_nang,
       u.full_name AS chu_nuoi, u.username, u.phone,
       to_char(p.created_at AT TIME ZONE 'Asia/Ho_Chi_Minh', 'DD/MM/YYYY') AS ngay_tao
FROM public.pets p
JOIN public.users u ON u.id = p.user_id
ORDER BY p.created_at DESC;

-- 3.2 Mỗi chủ nuôi có bao nhiêu thú cưng
SELECT u.full_name AS chu_nuoi, u.username, COUNT(p.id) AS so_thu_cung
FROM public.users u
LEFT JOIN public.pets p ON p.user_id = u.id
WHERE u.role = 'customer'
GROUP BY u.id, u.full_name, u.username
ORDER BY so_thu_cung DESC;


-- =============================================================================
-- PHẦN 4. BẢNG DIAGNOSIS_RECORDS (BỆNH ÁN CHẨN ĐOÁN AI)
-- =============================================================================

-- 4.1 Bệnh án gần nhất: thú cưng, chủ nuôi, kết quả AI, bác sĩ thẩm định
SELECT to_char(d.created_at AT TIME ZONE 'Asia/Ho_Chi_Minh', 'DD/MM/YYYY HH24:MI') AS thoi_gian,
       p.name AS thu_cung, u.full_name AS chu_nuoi,
       d.disease_name_vi AS ket_qua_ai, round(d.confidence::numeric, 1) AS do_tin_cay_pct,
       d.severity AS muc_do, d.review_status AS tham_dinh,
       d.doctor_name AS bac_si, d.doctor_corrected_disease AS bac_si_sua_thanh
FROM public.diagnosis_records d
LEFT JOIN public.pets  p ON p.id = d.pet_id
LEFT JOIN public.users u ON u.id = d.user_id
ORDER BY d.created_at DESC
LIMIT 50;

-- 4.2 Thống kê kết quả AI theo bệnh
SELECT disease_name_vi AS benh, COUNT(*) AS so_ca,
       round(AVG(confidence)::numeric, 1) AS tin_cay_tb_pct
FROM public.diagnosis_records
GROUP BY disease_name_vi
ORDER BY so_ca DESC;

-- 4.3 Active Learning: bác sĩ đồng ý / sửa nhãn AI bao nhiêu ca, tỷ lệ AI đúng
SELECT review_status AS trang_thai_tham_dinh, COUNT(*) AS so_ca,
       round(100.0 * COUNT(*) / NULLIF(SUM(COUNT(*)) OVER (), 0), 1) AS ty_le_pct
FROM public.diagnosis_records
GROUP BY review_status
ORDER BY so_ca DESC;

-- 4.4 Các ca bác sĩ sửa nhãn (dữ liệu "khó" dùng để huấn luyện lại AI)
SELECT to_char(reviewed_at AT TIME ZONE 'Asia/Ho_Chi_Minh', 'DD/MM/YYYY HH24:MI') AS ngay_tham_dinh,
       disease_name_vi AS ai_du_doan, doctor_corrected_disease AS bac_si_sua_thanh,
       doctor_name AS bac_si, doctor_notes AS ghi_chu
FROM public.diagnosis_records
WHERE review_status = 'corrected'
ORDER BY reviewed_at DESC;


-- =============================================================================
-- PHẦN 5. BẢNG APPOINTMENTS (LỊCH HẸN & THANH TOÁN VIETQR / SEPAY)
-- =============================================================================

-- 5.1 Lịch hẹn gần nhất kèm trạng thái khám và thanh toán
SELECT id AS ma_lich, queue_code AS stt, owner_name AS chu_nuoi, phone, pet_name AS thu_cung,
       service_title AS dich_vu,
       to_char(appointment_date::date, 'DD/MM/YYYY') AS ngay_kham, appointment_time AS ca_kham,
       status AS trang_thai_kham, payment_status AS thanh_toan, payment_amount AS so_tien,
       payment_memo AS noi_dung_ck,
       to_char(paid_at AT TIME ZONE 'Asia/Ho_Chi_Minh', 'DD/MM/YYYY HH24:MI:SS') AS thoi_diem_thanh_toan
FROM public.appointments
ORDER BY created_at DESC
LIMIT 50;

-- 5.2 Giao dịch đã thanh toán (đối soát tự động qua Webhook SePay)
SELECT id AS ma_lich, queue_code AS stt, owner_name AS chu_nuoi, payment_amount AS so_tien,
       payment_memo AS noi_dung_ck,
       to_char(paid_at AT TIME ZONE 'Asia/Ho_Chi_Minh', 'DD/MM/YYYY HH24:MI:SS') AS thoi_diem_thanh_toan
FROM public.appointments
WHERE payment_status = 'paid'
ORDER BY paid_at DESC;

-- 5.3 Doanh thu & số lịch theo trạng thái thanh toán
SELECT payment_status AS thanh_toan, COUNT(*) AS so_lich,
       SUM(CASE WHEN payment_status = 'paid' THEN payment_amount ELSE 0 END) AS doanh_thu_vnd
FROM public.appointments
GROUP BY payment_status
ORDER BY so_lich DESC;

-- 5.4 Số lịch hẹn theo ngày khám và ca khám (mỗi ca tối đa 12 người)
SELECT to_char(appointment_date::date, 'DD/MM/YYYY') AS ngay_kham, appointment_time AS ca_kham,
       COUNT(*) FILTER (WHERE status <> 'cancelled') AS da_dat,
       12 - COUNT(*) FILTER (WHERE status <> 'cancelled') AS con_trong
FROM public.appointments
GROUP BY appointment_date, appointment_time
ORDER BY appointment_date::date DESC, appointment_time;

-- 5.5 Lịch hẹn kèm tài khoản người đặt (appointments.user_id là TEXT nên ép kiểu khi JOIN)
SELECT a.id AS ma_lich, u.username, u.email, a.pet_name AS thu_cung,
       to_char(a.appointment_date::date, 'DD/MM/YYYY') AS ngay_kham,
       a.payment_status AS thanh_toan, a.doctor_pre_diagnosis AS ket_qua_kham_so_bo
FROM public.appointments a
LEFT JOIN public.users u ON u.id::text = a.user_id
ORDER BY a.created_at DESC
LIMIT 50;


-- =============================================================================
-- PHẦN 6. BẢNG DISEASES (TỪ ĐIỂN BỆNH)
-- =============================================================================

-- 6.1 Từ điển 4 bệnh da liễu
SELECT disease_key AS ma_benh, name_vi AS ten_benh, name_en AS ten_tieng_anh,
       severity_level AS muc_do,
       CASE WHEN is_zoonotic THEN 'Có thể lây sang người' ELSE 'Không lây sang người' END AS lay_sang_nguoi,
       cause AS nguyen_nhan
FROM public.diseases
ORDER BY disease_key;

-- 6.2 Triệu chứng lâm sàng của từng bệnh (tách mảng JSON thành từng dòng)
SELECT name_vi AS ten_benh, jsonb_array_elements_text(clinical_symptoms) AS trieu_chung
FROM public.diseases
ORDER BY name_vi;
