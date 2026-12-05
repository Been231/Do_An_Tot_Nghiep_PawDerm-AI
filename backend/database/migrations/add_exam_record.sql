-- ============================================================================
-- PawDerm AI — Bổ sung cột hồ sơ khám cho bảng appointments (an toàn, KHÔNG xóa dữ liệu)
-- Chạy 1 lần trong Supabase > SQL Editor.
--
-- exam_record (JSONB) lưu toàn bộ hồ sơ khám của bác sĩ không có cột riêng:
--   hỏi bệnh, sinh hiệu, vị trí/dạng tổn thương, kết quả xét nghiệm, chẩn đoán phân biệt,
--   đơn thuốc, hẹn tái khám, mức độ, thời điểm gọi khám/hoàn tất,
--   và bản sao kết quả AI đính kèm (ảnh, nhãn, độ tin cậy, phân bố xác suất).
-- ============================================================================
ALTER TABLE public.appointments
    ADD COLUMN IF NOT EXISTS exam_record JSONB NOT NULL DEFAULT '{}'::JSONB;

COMMENT ON COLUMN public.appointments.exam_record IS
    'Hồ sơ khám của bác sĩ (hỏi bệnh, sinh hiệu, xét nghiệm, chẩn đoán, đơn thuốc, tái khám) + bản sao kết quả AI';

-- Trạng thái ca khám có thêm 'no_show' (bệnh nhân vắng mặt khi gọi số)
COMMENT ON COLUMN public.appointments.status IS
    'pending | in_progress | completed | no_show | cancelled (confirmed: dữ liệu cũ)';
