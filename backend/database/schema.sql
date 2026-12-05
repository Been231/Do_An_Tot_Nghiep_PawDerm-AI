-- #############################################################################
-- ⚠️ CẢNH BÁO: KHÔNG CHẠY FILE NÀY TRÊN SUPABASE ĐANG CÓ DỮ LIỆU THẬT!
-- File chứa DROP TABLE public.diseases và public.appointments -> MẤT toàn bộ lịch hẹn & giao dịch.
-- Chỉ dùng để khởi tạo một database MỚI. Muốn XEM dữ liệu, dùng: backend/database/xem_du_lieu.sql
-- #############################################################################

-- ============================================================================
-- PAWDERM AI — THIẾT KẾ CƠ SỞ DỮ LIỆU QUAN HỆ CHUẨN HÓA (POSTGRESQL / SUPABASE)
-- Kiến trúc tinh gọn gồm 5 bảng cốt lõi & 4 lớp bệnh học (4 Classes):
--   1. users              : Quản lý tài khoản & phân quyền (customer | doctor | admin)
--   2. pets               : Hồ sơ thú cưng của khách hàng
--   3. diseases           : Từ điển 4 nhóm bệnh chuẩn (ringworm | demodicosis | dermatitis | healthy)
--   4. diagnosis_records  : Kết quả chẩn đoán AI & Thẩm định Active Learning của Bác sĩ
--   5. appointments       : Lịch hẹn khám bệnh viện, cấp số thứ tự (STT) & Thanh toán VietQR
-- ============================================================================

CREATE EXTENSION IF NOT EXISTS "uuid-ossp";

-- ============================================================================
-- 1. BẢNG users: Tài khoản người dùng & Phân quyền 3 vai trò (12 cột cốt lõi)
-- ============================================================================
CREATE TABLE IF NOT EXISTS public.users (
    id              UUID PRIMARY KEY DEFAULT uuid_generate_v4(),
    username        TEXT NOT NULL UNIQUE,
    password        TEXT NOT NULL,
    full_name       TEXT NOT NULL DEFAULT '',
    phone           TEXT NOT NULL DEFAULT '',
    email           TEXT DEFAULT '',
    address         TEXT DEFAULT '',
    role            TEXT NOT NULL DEFAULT 'customer', -- 'customer' | 'doctor' | 'admin'
    status          TEXT NOT NULL DEFAULT 'active',   -- 'active' | 'locked' | 'pending_approval'
    specialty       TEXT DEFAULT '',                  -- Chuyên khoa (dành cho Bác sĩ)
    clinic_name     TEXT DEFAULT '',                  -- Đơn vị công tác (dành cho Bác sĩ)
    created_at      TIMESTAMPTZ NOT NULL DEFAULT NOW()
);

-- Xóa cột thừa trên bảng users hiện có
ALTER TABLE IF EXISTS public.users
    DROP COLUMN IF EXISTS certificate_url;

-- ============================================================================
-- 2. BẢNG pets: Hồ sơ thú cưng của Khách hàng (9 cột cốt lõi)
-- ============================================================================
CREATE TABLE IF NOT EXISTS public.pets (
    id              UUID PRIMARY KEY DEFAULT uuid_generate_v4(),
    user_id         UUID NOT NULL REFERENCES public.users(id) ON DELETE CASCADE,
    name            TEXT NOT NULL,
    species         TEXT NOT NULL DEFAULT 'Chó 🐶',
    breed           TEXT DEFAULT 'Chưa rõ',
    age             TEXT DEFAULT '1 tuổi',
    weight          TEXT DEFAULT 'Chưa cân',
    notes           TEXT DEFAULT '',
    created_at      TIMESTAMPTZ NOT NULL DEFAULT NOW()
);

-- Xóa 3 cột giao diện dư thừa trên bảng pets hiện có
ALTER TABLE IF EXISTS public.pets
    DROP COLUMN IF EXISTS avatar,
    DROP COLUMN IF EXISTS health_status,
    DROP COLUMN IF EXISTS status_badge;

CREATE INDEX IF NOT EXISTS idx_pets_user_id ON public.pets(user_id);

-- ============================================================================
-- 3. BẢNG diseases: Danh mục 4 nhóm trạng thái da liễu chuẩn (4 AI Classes)
--    1. ringworm    (Nam_da)    -> Bệnh nấm da
--    2. demodicosis (Ghe_da)    -> Bệnh ghẻ da
--    3. dermatitis  (Ve_ran)    -> Viêm da & Ve rận
--    4. healthy     (Khoe_manh) -> Da khỏe mạnh
-- ============================================================================
DROP TABLE IF EXISTS public.diseases CASCADE;

CREATE TABLE public.diseases (
    disease_key         TEXT PRIMARY KEY,                -- Khóa chính chuẩn 4 class
    name_vi             TEXT NOT NULL,
    name_en             TEXT NOT NULL,
    cause               TEXT NOT NULL DEFAULT '',
    clinical_symptoms   JSONB DEFAULT '[]'::JSONB,
    severity_level      TEXT NOT NULL DEFAULT 'Trung bình', -- 'Bình thường' | 'Trung bình' | 'Nguy hiểm'
    is_zoonotic         BOOLEAN NOT NULL DEFAULT FALSE,
    zoonotic_warning    TEXT DEFAULT '',
    home_first_aid      JSONB DEFAULT '[]'::JSONB,
    emergency_signs     JSONB DEFAULT '[]'::JSONB,
    updated_at          TIMESTAMPTZ NOT NULL DEFAULT NOW()
);

INSERT INTO public.diseases (
    disease_key, name_vi, name_en, cause, clinical_symptoms,
    severity_level, is_zoonotic, zoonotic_warning, home_first_aid, emergency_signs
)
VALUES
(
    'ringworm',
    'Bệnh nấm da',
    'Ringworm (Dermatophytosis)',
    'Do vi nấm sợi (chủ yếu là Microsporum canis, Trichophyton mentagrophytes) xâm nhập và ký sinh tại lớp tế bào sừng của da, móng và thân lông.',
    '["Vùng tổn thương rụng lông hình tròn hoặc bầu dục giống đồng xu, viền đỏ hơi gồ cao.", "Bề mặt da đóng nhiều vảy gàu trắng hoặc xám tro.", "Ngứa ngáy khiến thú cưng gãi, cọ xát hoặc liếm liên tục.", "Sợi lông xung quanh khô giòn và dễ gãy sát gốc chân lông."]'::JSONB,
    'Trung bình',
    TRUE,
    '⚠️ Bệnh CÓ NGUY CƠ LÂY SANG NGƯỜI (đặc biệt trẻ nhỏ và người có da nhạy cảm). Cần cách ly ổ nằm và đeo găng tay y tế khi bôi thuốc!',
    '["Đeo vòng chống liếm (loa Elizabeth) ngay để ngăn phát tán bào tử nấm sang vùng da lành.", "Vệ sinh vùng tổn thương bằng nước muối sinh lý 0.9% hoặc dung dịch sát khuẩn Povidine pha loãng.", "Đeo găng tay y tế khi tiếp xúc và bôi thuốc cho thú cưng.", "Giặt sạch đệm ngủ, khử trùng chuồng nuôi và dụng cụ chăm sóc."]'::JSONB,
    '["Tổn thương nấm lan rộng trên 30% diện tích cơ thể.", "Vùng da chảy dịch mủ vàng, lở loét sâu do bội nhiễm vi khuẩn thứ phát.", "Thú cưng sốt cao trên 39.5°C, lờ đờ, bỏ ăn."]'::JSONB
),
(
    'demodicosis',
    'Bệnh ghẻ da',
    'Demodicosis (Mange)',
    'Do ký sinh trùng ghẻ Demodex canis hoặc Sarcoptes scabiei đào hang và sinh sôi dày đặc trong nang lông, tuyến bã nhờn khi miễn dịch da suy giảm.',
    '["Rụng lông khởi phát quanh hốc mắt (hình kính râm), quanh mép miệng và kẽ chân.", "Bề mặt da dày cộm, sần sùi, tăng sắc tố chuyển màu xám đen (sạm da).", "Da tiết dịch nhờn rít kèm mùi hôi tanh đặc trưng.", "Ngứa ngáy dữ dội làm trầy xước và chảy máu biểu bì."]'::JSONB,
    'Nguy hiểm',
    FALSE,
    'Ghẻ Demodex đặc hiệu theo loài nên ít lây sang người, nhưng thể ghẻ Sarcoptic có thể gây ngứa nhẹ khi tiếp xúc gần.',
    '["Bổ sung dinh dưỡng giàu Omega-3, Vitamin E và Kẽm để nâng cao miễn dịch da.", "Tuyệt đối không tự ý dùng thuốc bôi chứa Corticoid vì làm ghẻ bùng phát nặng hơn.", "Cắt ngắn móng chân và đeo loa bảo vệ tránh thú cưng cào rách da mặt."]'::JSONB,
    '["Ghẻ toàn thân lan kín cơ thể kèm sốt cao do viêm mô tế bào sâu.", "Da phù nề, chảy máu hoặc mủ vàng liên tục, hạch bạch huyết sưng to."]'::JSONB
),
(
    'dermatitis',
    'Viêm da & Ve rận',
    'Dermatitis & Flea Allergy',
    'Do ngoại ký sinh trùng (ve chó, rận, bọ chét) cắn đốt gây phản ứng viêm da dị ứng cấp tính kết hợp bội nhiễm tụ cầu khuẩn (Staphylococcus).',
    '["Vùng da bụng, bẹn, gốc đuôi và cổ ửng đỏ rực, sưng nóng.", "Xuất hiện nhiều nốt mụn mủ trắng hoặc mảng trợt loét ướt rỉ dịch huyết thanh.", "Thú cưng liên tục liếm bàn chân, cắn gốc đuôi và gãi mạnh.", "Phát hiện ve rận sống hoặc hạt phân bọ chét màu nâu đen dưới chân lông."]'::JSONB,
    'Trung bình',
    FALSE,
    'Viêm da cơ địa không lây, tuy nhiên bọ chét và ve rận từ thú cưng có thể nhảy sang đốt người nếu không diệt trừ môi trường.',
    '["Tách bỏ ve rận bằng nhíp chuyên dụng và vệ sinh vết đốt bằng dung dịch sát khuẩn dịu nhẹ.", "Chườm mát bằng gạc thấm nước muối sinh lý 0.9% để làm dịu vùng da nóng đỏ.", "Tắm bằng sữa tắm kháng khuẩn dịu nhẹ có độ pH 6.5 - 7.5 cân bằng cho chó mèo."]'::JSONB,
    '["Mảng viêm loét ướt (Hot spot) lan nhanh và chảy dịch mủ diện rộng.", "Thú cưng thiếu máu, niêm mạc nhợt nhạt do mật độ ve rận ký sinh quá nhiều."]'::JSONB
),
(
    'healthy',
    'Da khỏe mạnh',
    'Healthy Skin & Coat',
    'Sinh lý biểu bì bình thường. Không phát hiện dấu hiệu tổn thương, vi nấm hay ký sinh trùng trên bề mặt da và nang lông.',
    '["Bề mặt da mềm mại, hồng hào tự nhiên, không có vảy gàu hay mụn mủ.", "Lớp lông mọc đều đặn, bóng mượt, không có mảng rụng lông bất thường.", "Thú cưng sinh hoạt vui vẻ, không gãi ngứa hay liếm cắn da liên tục."]'::JSONB,
    'Bình thường',
    FALSE,
    'An toàn tuyệt đối. Thú cưng hoàn toàn khỏe mạnh, không có nguy cơ lây nhiễm.',
    '["Duy trì chế độ dinh dưỡng giàu Omega-3, Omega-6 và Kẽm giúp da lông bóng khỏe.", "Chải lông định kỳ 2 - 3 lần/tuần và sấy khô kỹ sau mỗi lần tắm.", "Nhỏ gáy hoặc uống thuốc phòng ngừa ve rận, bọ chét định kỳ hàng tháng."]'::JSONB,
    '["Hiện tại không có dấu hiệu bất thường. Tiếp tục duy trì lịch chăm sóc định kỳ."]'::JSONB
);

-- ============================================================================
-- 4. BẢNG diagnosis_records: Hồ sơ chẩn đoán AI & Thẩm định Active Learning (16 cột cốt lõi)
-- ============================================================================
CREATE TABLE IF NOT EXISTS public.diagnosis_records (
    id                          UUID PRIMARY KEY DEFAULT uuid_generate_v4(),
    user_id                     UUID NOT NULL REFERENCES public.users(id) ON DELETE CASCADE,
    pet_id                      UUID NOT NULL REFERENCES public.pets(id) ON DELETE CASCADE,
    disease_key                 TEXT NOT NULL,                   -- 'ringworm' | 'demodicosis' | 'dermatitis' | 'healthy'
    disease_name_vi             TEXT NOT NULL,                   -- 'Bệnh nấm da' | 'Bệnh ghẻ da' | 'Viêm da & Ve rận' | 'Da khỏe mạnh'
    confidence                  FLOAT8 NOT NULL DEFAULT 0.0,     -- Độ tin cậy AI (%)
    probabilities               JSONB DEFAULT '[]'::JSONB,       -- Phân bố xác suất 4 lớp (%)
    severity                    TEXT DEFAULT 'Trung bình',       -- 'Bình thường' | 'Trung bình' | 'Nguy hiểm'
    clinical_notes              TEXT DEFAULT '',                 -- Triệu chứng lâm sàng ghi nhận
    image_url                   TEXT DEFAULT '',                 -- Ảnh vùng da
    review_status               TEXT NOT NULL DEFAULT 'pending', -- 'pending' | 'agreed' | 'corrected'
    doctor_name                 TEXT DEFAULT '',
    doctor_corrected_disease    TEXT DEFAULT '',                 -- Nhãn chuẩn Bác sĩ sửa lại (Hard Sample)
    doctor_notes                TEXT DEFAULT '',
    reviewed_at                 TIMESTAMPTZ,
    created_at                  TIMESTAMPTZ NOT NULL DEFAULT NOW()
);

-- Xóa 7 cột rườm rà không cần thiết trên bảng diagnosis_records hiện có
ALTER TABLE IF EXISTS public.diagnosis_records
    DROP COLUMN IF EXISTS disease_name_en,
    DROP COLUMN IF EXISTS severity_badge,
    DROP COLUMN IF EXISTS recovery_score,
    DROP COLUMN IF EXISTS treatment_applied,
    DROP COLUMN IF EXISTS day_number,
    DROP COLUMN IF EXISTS progression_notes,
    DROP COLUMN IF EXISTS reviewed_by;

-- Chuẩn hóa toàn bộ dữ liệu diagnosis_records về đúng 4 class chuẩn
UPDATE public.diagnosis_records
SET disease_key = 'ringworm', disease_name_vi = 'Bệnh nấm da', severity = 'Trung bình'
WHERE disease_key IN ('ringworm', 'nam_da') OR disease_name_vi ILIKE '%nấm%';

UPDATE public.diagnosis_records
SET disease_key = 'demodicosis', disease_name_vi = 'Bệnh ghẻ da', severity = 'Nguy hiểm'
WHERE disease_key IN ('demodicosis', 'ghe_da', 'mange') OR disease_name_vi ILIKE '%ghẻ%';

UPDATE public.diagnosis_records
SET disease_key = 'dermatitis', disease_name_vi = 'Viêm da & Ve rận', severity = 'Trung bình'
WHERE disease_key IN ('dermatitis', 've_ran', 'flea_allergy') OR disease_name_vi ILIKE '%viêm%' OR disease_name_vi ILIKE '%ve%';

UPDATE public.diagnosis_records
SET disease_key = 'healthy', disease_name_vi = 'Da khỏe mạnh', severity = 'Bình thường'
WHERE disease_key NOT IN ('ringworm', 'demodicosis', 'dermatitis');

CREATE INDEX IF NOT EXISTS idx_diag_user_id       ON public.diagnosis_records(user_id);
CREATE INDEX IF NOT EXISTS idx_diag_pet_id        ON public.diagnosis_records(pet_id);
CREATE INDEX IF NOT EXISTS idx_diag_disease_key   ON public.diagnosis_records(disease_key);
CREATE INDEX IF NOT EXISTS idx_diag_review_status ON public.diagnosis_records(review_status);
CREATE INDEX IF NOT EXISTS idx_diag_created       ON public.diagnosis_records(created_at DESC);

-- ============================================================================
-- 5. BẢNG appointments: Lịch hẹn khám bệnh viện, Số thứ tự (STT) & VietQR (21 cột chuẩn)
-- ============================================================================
DROP TABLE IF EXISTS public.appointments CASCADE;

CREATE TABLE public.appointments (
    id                      TEXT PRIMARY KEY,
    queue_number            INT DEFAULT 1,
    queue_code              TEXT DEFAULT 'STT-01',
    user_id                 TEXT NOT NULL,
    owner_name              TEXT NOT NULL,
    phone                   TEXT NOT NULL,
    pet_name                TEXT NOT NULL,
    pet_species             TEXT DEFAULT 'Chó / Mèo',
    service_title           TEXT NOT NULL,
    appointment_date        TEXT NOT NULL,
    appointment_time        TEXT NOT NULL,
    notes                   TEXT DEFAULT '',
    status                  TEXT NOT NULL DEFAULT 'pending',         -- 'pending' | 'in_progress' | 'completed' | 'no_show' | 'cancelled'
    payment_status          TEXT NOT NULL DEFAULT 'pending_payment', -- 'pending_payment' | 'paid' | 'expired'
    payment_amount          NUMERIC DEFAULT 200000,
    payment_memo            TEXT DEFAULT '',
    paid_at                 TIMESTAMPTZ,
    doctor_name             TEXT DEFAULT 'BS. CKII Nguyễn Thị Mai Hương',
    doctor_pre_diagnosis    TEXT DEFAULT '',
    doctor_advice           TEXT DEFAULT '',
    ai_diagnosis_id         TEXT DEFAULT '',
    exam_record             JSONB NOT NULL DEFAULT '{}'::JSONB,       -- Hồ sơ khám bác sĩ + bản sao kết quả AI
    created_at              TIMESTAMPTZ NOT NULL DEFAULT NOW()
);

CREATE INDEX IF NOT EXISTS idx_appointments_user_id ON public.appointments(user_id);
CREATE INDEX IF NOT EXISTS idx_appointments_status  ON public.appointments(status);
CREATE INDEX IF NOT EXISTS idx_appointments_payment ON public.appointments(payment_status);

INSERT INTO public.appointments (
    id, queue_number, queue_code, user_id, owner_name, phone, pet_name, pet_species,
    service_title, appointment_date, appointment_time, notes, status,
    payment_status, payment_amount, payment_memo, paid_at,
    doctor_name, doctor_pre_diagnosis, doctor_advice, ai_diagnosis_id
)
VALUES
(
    'APT-20261102-001', 1, 'STT-01', '8cb7a542-dc84-4ad1-97b5-94a2a72e24d7',
    'Nguyễn Văn Khách', '0901234567', 'Bé Miu Miu', 'Mèo 🐱 Anh lông ngắn',
    'Khám da liễu chuyên sâu & Soi tươi vi nấm', '2026-11-02', '08:00 - 09:30',
    'Vùng sống lưng rụng lông tròn như đồng xu, bé gãi liên tục rỉ dịch vàng.',
    'completed', 'paid', 350000, 'PAWDERM APT-20261102-001', NOW(),
    'BS. CKII Nguyễn Thị Mai Hương', 'Bệnh nấm da',
    'Đeo loa chống liếm liên tục, tránh tắm xà phòng thảo dược lạ. Chuẩn bị cạo vảy soi tươi dưới kính hiển vi.',
    '1645ff67-b323-4c55-a74d-46ae7be690f0'
),
(
    'APT-20261102-002', 2, 'STT-02', '405e8fa2-8507-47a5-b1a7-840ab2316209',
    'Trần Thị Thúy Hằng', '0912345678', 'Bé Lu Lu', 'Chó 🐶 Poodle Toy',
    'Khám sơ bộ & Hội chẩn sau kết quả AI', '2026-11-02', '08:00 - 09:30',
    'Rụng lông quanh 2 viền mắt và mõm tạo thành quầng kính râm sạm màu.',
    'pending', 'paid', 200000, 'PAWDERM APT-20261102-002', NOW(),
    'BS. CKII Nguyễn Thị Mai Hương', 'Bệnh ghẻ da',
    '', 'case-doc-004'
),
(
    'APT-20261102-003', 3, 'STT-03', 'fab47e09-941f-49fa-86d0-650b3acf3c0d',
    'Lê Hoàng Phúc', '0988776655', 'Bé Milo', 'Chó 🐶 Corgi Pembroke',
    'Cấp cứu viêm da lở loét & Dị ứng cấp', '2026-11-02', '08:00 - 09:30',
    'Vùng bụng ửng đỏ rực, nhiều mụn mủ nhỏ li ti vỡ đóng vảy.',
    'pending', 'paid', 300000, 'PAWDERM APT-20261102-003', NOW(),
    'BS. CKII Nguyễn Thị Mai Hương', 'Viêm da & Ve rận',
    '', 'case-doc-002'
),
(
    'APT-20261102-004', 1, 'STT-01', '2a169cd0-a1e2-491e-a8ae-2d6184d29de3',
    'Võ Hữu Tình', '0933445566', 'Bé Bông Gòn', 'Mèo 🐱 Ba Tư lông dài',
    'Tái khám & Đánh giá tiến độ hồi phục', '2026-11-02', '09:30 - 11:00',
    'Sau 1 tuần xịt Fungikur và tắm Ketoconazole, vùng tai đã mọc lông tơ lại.',
    'confirmed', 'paid', 150000, 'PAWDERM APT-20261102-004', NOW(),
    'BS. CKII Nguyễn Thị Mai Hương', 'Bệnh nấm da',
    'Duy trì xịt Fungikur 1 lần/ngày vào buổi tối, tắm dầu gội dược liệu 1 lần/tuần.',
    'diag-hist-001'
),
(
    'APT-20261102-006', 4, 'STT-04', '8cb7a542-dc84-4ad1-97b5-94a2a72e24d7',
    'Nguyễn Văn Khách', '0901234567', 'Miu Miu', 'Mèo 🐱',
    'Khám da liễu chuyên sâu & Soi tươi vi nấm', '2026-11-02', '08:00 - 09:30',
    'Bé vừa quét AI phát hiện nấm da, vùng cổ rụng lông tròn đỏ và ngứa nhiều.',
    'confirmed', 'paid', 350000, 'PAWDERM APT-20261102-006', NOW(),
    'BS. CKII Nguyễn Thị Mai Hương', 'Da khỏe mạnh',
    'Không tắm xà phòng hoặc bôi thuốc lạ trong 24h trước khi đến viện để soi vi nấm chuẩn xác.',
    '1c513c72-3a50-4661-bc03-d0a6ecb80023'
);

-- ============================================================================
-- 5b. CHUYỂN KHOẢN SEPAY CHƯA KHỚP (admin gán vào lịch hẹn hoặc bỏ qua)
-- ============================================================================
CREATE TABLE IF NOT EXISTS public.unmatched_payments (
    id                       TEXT PRIMARY KEY,
    gateway                  TEXT DEFAULT '',
    account_number           TEXT DEFAULT '',
    amount                   NUMERIC NOT NULL DEFAULT 0,
    content                  TEXT DEFAULT '',
    reference_code           TEXT DEFAULT '',
    transaction_date         TEXT DEFAULT '',
    reason                   TEXT DEFAULT '',
    suggested_appointment_id TEXT DEFAULT '',
    status                   TEXT NOT NULL DEFAULT 'unmatched',  -- 'unmatched' | 'resolved' | 'ignored'
    resolved_appointment_id  TEXT DEFAULT '',
    resolved_at              TIMESTAMPTZ,
    created_at               TIMESTAMPTZ NOT NULL DEFAULT NOW()
);
CREATE INDEX IF NOT EXISTS idx_unmatched_payments_status ON public.unmatched_payments(status);

-- ============================================================================
-- 6. BẬT ROW LEVEL SECURITY (RLS): CHẶN TRUY CẬP TRỰC TIẾP BẰNG ANON KEY
-- ============================================================================
-- Backend FastAPI dùng SUPABASE_SERVICE_KEY (service_role bỏ qua RLS) nên vẫn đọc ghi bình thường.
-- Không tạo policy cho anon / authenticated => trình duyệt không thể truy cập DB trực tiếp.
ALTER TABLE IF EXISTS public.users ENABLE ROW LEVEL SECURITY;
ALTER TABLE IF EXISTS public.pets ENABLE ROW LEVEL SECURITY;
ALTER TABLE IF EXISTS public.diseases ENABLE ROW LEVEL SECURITY;
ALTER TABLE IF EXISTS public.diagnosis_records ENABLE ROW LEVEL SECURITY;
ALTER TABLE IF EXISTS public.appointments ENABLE ROW LEVEL SECURITY;
ALTER TABLE IF EXISTS public.unmatched_payments ENABLE ROW LEVEL SECURITY;
