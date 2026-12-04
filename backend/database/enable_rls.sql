-- =============================================================================
-- PawDerm AI - BẬT ROW LEVEL SECURITY (RLS) CHO TOÀN BỘ BẢNG
-- =============================================================================
-- Mục đích: chặn mọi truy cập trực tiếp vào DB bằng anon / publishable key
-- (key này nằm công khai trong trình duyệt). Chỉ Backend FastAPI dùng
-- SECRET / service_role key mới đọc ghi được (service_role bỏ qua RLS).
--
-- CHỈ CHẠY SAU KHI:
--   1. Đã thêm biến SUPABASE_SERVICE_KEY (Supabase Dashboard -> Settings -> API Keys
--      -> Secret key / service_role) vào Railway.
--   2. Backend đã deploy lại và log KHÔNG còn dòng
--      "[WARN] Chua dat SUPABASE_SERVICE_KEY".
-- Chạy trước bước trên thì backend (đang dùng anon key) sẽ không đọc được dữ liệu.
--
-- Cách chạy: Supabase Dashboard -> SQL Editor -> dán toàn bộ file -> Run.
-- =============================================================================

ALTER TABLE IF EXISTS public.users             ENABLE ROW LEVEL SECURITY;
ALTER TABLE IF EXISTS public.pets              ENABLE ROW LEVEL SECURITY;
ALTER TABLE IF EXISTS public.diseases          ENABLE ROW LEVEL SECURITY;
ALTER TABLE IF EXISTS public.diagnosis_records ENABLE ROW LEVEL SECURITY;
ALTER TABLE IF EXISTS public.appointments      ENABLE ROW LEVEL SECURITY;

-- Không tạo policy nào cho anon / authenticated => mặc định từ chối tất cả.

-- Kiểm tra: cột rowsecurity phải là true cho cả 5 bảng
SELECT tablename, rowsecurity
FROM pg_tables
WHERE schemaname = 'public'
  AND tablename IN ('users', 'pets', 'diseases', 'diagnosis_records', 'appointments');

-- HOÀN TÁC KHẨN CẤP (nếu app lỗi do chưa đặt SUPABASE_SERVICE_KEY):
-- ALTER TABLE public.users             DISABLE ROW LEVEL SECURITY;
-- ALTER TABLE public.pets              DISABLE ROW LEVEL SECURITY;
-- ALTER TABLE public.diseases          DISABLE ROW LEVEL SECURITY;
-- ALTER TABLE public.diagnosis_records DISABLE ROW LEVEL SECURITY;
-- ALTER TABLE public.appointments      DISABLE ROW LEVEL SECURITY;
