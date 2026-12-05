-- ============================================================================
-- PawDerm AI — (1) Bảng chuyển khoản SePay chưa khớp  (2) Đổi tên gói khám cũ
-- An toàn, KHÔNG xóa dữ liệu. Chạy 1 lần trong Supabase > SQL Editor.
-- ============================================================================

-- (1) Khoản tiền vào từ SePay mà hệ thống không tự ghép được vào lịch hẹn nào
--     (sai/thiếu nội dung, chuyển thiếu tiền, tiền về muộn khi lịch đã hết hạn...).
--     Admin xem ở tab "Giao dịch & đối soát VietQR" để gán vào đúng lịch hoặc bỏ qua.
CREATE TABLE IF NOT EXISTS public.unmatched_payments (
    id                       TEXT PRIMARY KEY,                 -- id giao dịch SePay
    gateway                  TEXT DEFAULT '',                  -- ngân hàng (OCB...)
    account_number           TEXT DEFAULT '',
    amount                   NUMERIC NOT NULL DEFAULT 0,
    content                  TEXT DEFAULT '',                  -- nội dung chuyển khoản gốc
    reference_code           TEXT DEFAULT '',                  -- mã tham chiếu ngân hàng
    transaction_date         TEXT DEFAULT '',
    reason                   TEXT DEFAULT '',                  -- vì sao không tự ghép được
    suggested_appointment_id TEXT DEFAULT '',                  -- mã lịch đọc được trong nội dung (nếu có)
    status                   TEXT NOT NULL DEFAULT 'unmatched',-- 'unmatched' | 'resolved' | 'ignored'
    resolved_appointment_id  TEXT DEFAULT '',
    resolved_at              TIMESTAMPTZ,
    created_at               TIMESTAMPTZ NOT NULL DEFAULT NOW()
);
CREATE INDEX IF NOT EXISTS idx_unmatched_payments_status ON public.unmatched_payments(status);

-- Bật RLS giống bảng appointments (backend dùng service key thì vẫn đọc/ghi bình thường)
DO $$
BEGIN
    IF (SELECT relrowsecurity FROM pg_class WHERE oid = 'public.appointments'::regclass) THEN
        ALTER TABLE public.unmatched_payments ENABLE ROW LEVEL SECURITY;
    END IF;
END $$;

-- (2) Đổi tên gói khám của các lịch cũ sang tên mới (giá các gói không đổi)
UPDATE public.appointments SET service_title = 'Khám da liễu tổng quát (đối chiếu kết quả AI)'
 WHERE service_title IN ('Khám sơ bộ & tư vấn sau chẩn đoán AI', 'Khám sơ bộ & Hội chẩn sau kết quả AI');

UPDATE public.appointments SET service_title = 'Khám chuyên sâu & soi tươi tìm nấm, ghẻ'
 WHERE service_title IN ('Khám da liễu chuyên sâu & soi tươi vi nấm', 'Khám da liễu chuyên sâu & Soi tươi vi nấm');

UPDATE public.appointments SET service_title = 'Khám & xử lý viêm da cấp, dị ứng'
 WHERE service_title IN ('Xử lý viêm da cấp tính & dị ứng ngoài da', 'Cấp cứu viêm da lở loét & Dị ứng cấp');

UPDATE public.appointments SET service_title = 'Tái khám theo hẹn của bác sĩ'
 WHERE service_title IN ('Tái khám & điều chỉnh phác đồ da liễu', 'Tái khám & Đánh giá tiến độ hồi phục');

-- Kiểm tra: không còn tên gói cũ
SELECT service_title, COUNT(*) AS so_lich FROM public.appointments GROUP BY service_title ORDER BY so_lich DESC;
