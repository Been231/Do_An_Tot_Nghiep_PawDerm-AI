-- ============================================================================
-- PawDerm AI — Xóa bản sao ảnh AI (base64 ~200 KB) lưu thừa trong lịch hẹn
-- Chạy 1 lần trong Supabase > SQL Editor. KHÔNG mất ảnh: ảnh gốc vẫn nằm trong
-- diagnosis_records và được hiển thị qua đường dẫn /api/media/diagnosis/<mã hồ sơ>.
-- Chỉ xóa ở các lịch đã có mã hồ sơ AI (ai_diagnosis_id); lịch không có mã thì giữ nguyên.
-- ============================================================================

-- Xem trước: số lịch có bản sao ảnh và dung lượng sẽ giải phóng
SELECT COUNT(*) AS so_lich_co_ban_sao,
       pg_size_pretty(SUM(LENGTH(exam_record->>'ai_image_url'))::BIGINT) AS dung_luong
FROM public.appointments
WHERE exam_record ? 'ai_image_url'
  AND ai_diagnosis_id ~* '^[0-9a-f]{8}-[0-9a-f]{4}-[0-9a-f]{4}-[0-9a-f]{4}-[0-9a-f]{12}$';

-- Xóa bản sao ảnh
UPDATE public.appointments
   SET exam_record = exam_record - 'ai_image_url'
 WHERE exam_record ? 'ai_image_url'
   AND ai_diagnosis_id ~* '^[0-9a-f]{8}-[0-9a-f]{4}-[0-9a-f]{4}-[0-9a-f]{4}-[0-9a-f]{12}$';

-- Kiểm tra: phải còn 0 lịch có bản sao
SELECT COUNT(*) AS con_lai
FROM public.appointments
WHERE exam_record ? 'ai_image_url'
  AND ai_diagnosis_id ~* '^[0-9a-f]{8}-[0-9a-f]{4}-[0-9a-f]{4}-[0-9a-f]{4}-[0-9a-f]{12}$';
