/**
 * Danh mục dùng chung cho quy trình khám bệnh của Bác sĩ thú y
 * (Phòng khám, Hồ sơ đã khám, In phiếu khám & đơn thuốc).
 */

// 4 nhóm bệnh da liễu chuẩn của hệ thống (trùng nhãn mô hình AI)
export const DIAGNOSIS_OPTIONS = [
  'Bệnh nấm da',
  'Bệnh ghẻ da',
  'Viêm da & Ve rận',
  'Da khỏe mạnh'
];

export const SEVERITY_LEVELS = [
  'Nhẹ - Theo dõi và điều trị tại nhà',
  'Trung bình - Điều trị ngoại trú, tái khám theo hẹn',
  'Nặng - Cần điều trị tích cực / theo dõi tại viện'
];

export const ITCH_LEVELS = ['Không ngứa', 'Ngứa nhẹ', 'Ngứa vừa', 'Ngứa nhiều, gãi liên tục'];

// Mẫu đơn thuốc gợi ý theo chẩn đoán (bác sĩ điều chỉnh liều theo cân nặng thực tế)
export const PRESCRIPTION_TEMPLATES = {
  'Bệnh nấm da': [
    { drug: 'Itraconazole 100mg', dosage: '5 mg/kg', usage: 'Uống 1 lần/ngày sau ăn', days: '21', quantity: '' },
    { drug: 'Dầu tắm Miconazole + Chlorhexidine 2%', dosage: 'Ủ 10 phút rồi xả', usage: 'Tắm 2 lần/tuần', days: '28', quantity: '1 chai' },
    { drug: 'Kem Clotrimazole 1%', dosage: 'Lớp mỏng', usage: 'Bôi vùng tổn thương 2 lần/ngày', days: '14', quantity: '1 tuýp' }
  ],
  'Bệnh ghẻ da': [
    { drug: 'Fluralaner (Bravecto)', dosage: '1 viên theo cân nặng', usage: 'Uống 1 liều, nhắc lại sau 12 tuần', days: '1', quantity: '1 viên' },
    { drug: 'Dầu tắm Benzoyl peroxide 2.5%', dosage: 'Ủ 10 phút rồi xả', usage: 'Tắm 1-2 lần/tuần', days: '28', quantity: '1 chai' },
    { drug: 'Cephalexin 250mg (nếu nhiễm khuẩn thứ phát)', dosage: '22 mg/kg', usage: 'Uống 2 lần/ngày', days: '14', quantity: '' }
  ],
  'Viêm da & Ve rận': [
    { drug: 'Afoxolaner (NexGard)', dosage: '1 viên theo cân nặng', usage: 'Uống 1 lần/tháng', days: '1', quantity: '1 viên' },
    { drug: 'Cephalexin 250mg', dosage: '22 mg/kg', usage: 'Uống 2 lần/ngày sau ăn', days: '14', quantity: '' },
    { drug: 'Oclacitinib (Apoquel) 5.4mg', dosage: '0.4 - 0.6 mg/kg', usage: 'Uống 2 lần/ngày (giảm ngứa)', days: '14', quantity: '' }
  ],
  'Da khỏe mạnh': [
    { drug: 'Omega-3 (dầu cá) bổ sung da lông', dosage: 'Theo cân nặng', usage: 'Trộn thức ăn 1 lần/ngày', days: '30', quantity: '1 lọ' }
  ]
};

export const ADVICE_TEMPLATES = {
  'Bệnh nấm da': 'Nấm da có thể lây sang người và vật nuôi khác: đeo găng khi bôi thuốc, cách ly bé, giặt/phơi nắng chăn nệm và vệ sinh khu vực ở bằng dung dịch sát khuẩn. Đeo loa chống liếm. Uống thuốc đủ liệu trình kể cả khi lông đã mọc lại.',
  'Bệnh ghẻ da': 'Tách riêng bé khỏi vật nuôi khác, vệ sinh chuồng/ổ nằm hằng ngày. Không tự ý dùng Ivermectin. Theo dõi bỏ ăn, sốt, da lở loét nặng thì đưa bé đến viện ngay.',
  'Viêm da & Ve rận': 'Diệt ve rận định kỳ hằng tháng cho tất cả vật nuôi trong nhà, xử lý môi trường sống. Giữ da khô thoáng, cắt tỉa lông vùng tổn thương. Dùng kháng sinh đủ ngày.',
  'Da khỏe mạnh': 'Da lông hiện ổn định. Duy trì tắm 1-2 tuần/lần bằng sữa tắm dịu nhẹ, chải lông thường xuyên, tẩy ve rận định kỳ và chế độ ăn giàu Omega-3.'
};

export const FOLLOW_UP_DAYS = {
  'Bệnh nấm da': 14,
  'Bệnh ghẻ da': 14,
  'Viêm da & Ve rận': 10,
  'Da khỏe mạnh': 0
};

export const STATUS_META = {
  pending: { label: 'Chờ khám', tone: 'slate' },
  in_progress: { label: 'Đang khám', tone: 'orange' },
  confirmed: { label: 'Đã chẩn đoán', tone: 'teal' },
  completed: { label: 'Hoàn tất', tone: 'green' },
  no_show: { label: 'Vắng mặt', tone: 'red' },
  cancelled: { label: 'Đã hủy', tone: 'red' }
};

export const emptyExam = () => ({
  // Bước 1. Hỏi bệnh & khám
  reason: '',
  symptom_duration: '',
  itch_level: ITCH_LEVELS[0],
  vitals: { weight: '', temperature: '' },
  lesion_description: '',
  // Bước 3. Điều trị
  prescriptions: [],
  follow_up_date: ''
});

/** Cảnh báo nhiệt độ ngoài khoảng bình thường (chó / mèo trưởng thành). */
export function temperatureWarning(temperature, species = '') {
  const isCat = String(species).toLowerCase().includes('mèo');
  const [lo, hi] = isCat ? [38.0, 39.2] : [37.5, 39.2];
  const v = parseFloat(String(temperature ?? '').replace(',', '.'));
  if (Number.isNaN(v)) return '';
  if (v < lo) return `Thấp (bình thường ${lo}–${hi})`;
  if (v > hi) return `Cao (bình thường ${lo}–${hi})`;
  return '';
}

export function addDaysISO(days) {
  const d = new Date();
  d.setDate(d.getDate() + days);
  const pad = (n) => String(n).padStart(2, '0');
  return `${d.getFullYear()}-${pad(d.getMonth() + 1)}-${pad(d.getDate())}`;
}
