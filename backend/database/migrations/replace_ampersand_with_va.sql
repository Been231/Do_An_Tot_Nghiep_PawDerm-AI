-- ============================================================================
-- PawDerm AI — Đổi ký hiệu "&" thành "và" trong dữ liệu hiển thị cho người dùng
-- An toàn, KHÔNG xóa dữ liệu. Chạy 1 lần trong Supabase > SQL Editor.
-- (Không đổi tên lớp bệnh "Viêm da & Ve rận": đây là nhãn chuẩn của mô hình AI.)
-- ============================================================================

-- (1) Tên gói khám của các lịch hẹn (giá các gói không đổi)
UPDATE public.appointments SET service_title = 'Khám chuyên sâu và soi tươi tìm nấm, ghẻ'
 WHERE service_title = 'Khám chuyên sâu & soi tươi tìm nấm, ghẻ';

UPDATE public.appointments SET service_title = 'Khám và xử lý viêm da cấp, dị ứng'
 WHERE service_title = 'Khám & xử lý viêm da cấp, dị ứng';

-- (2) Chuyên khoa của bác sĩ (vd: "Da liễu & Ký sinh trùng thú y")
UPDATE public.users SET specialty = REPLACE(specialty, ' & ', ' và ')
 WHERE specialty LIKE '% & %';

-- Kiểm tra
SELECT service_title, COUNT(*) AS so_lich FROM public.appointments GROUP BY service_title ORDER BY so_lich DESC;
SELECT username, specialty FROM public.users WHERE role = 'doctor';
