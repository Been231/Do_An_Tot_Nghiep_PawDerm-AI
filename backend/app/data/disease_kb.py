"""
Cơ sở tri thức bệnh học da liễu thú y (Veterinary Dermatology Knowledge Base)
Chuẩn hóa đúng 4 lớp (4 Classes) đồng bộ với mô hình YOLOv8 (data.yaml):
  1. ringworm    (Nam_da)    -> Bệnh nấm da
  2. demodicosis (Ghe_da)    -> Bệnh ghẻ da
  3. dermatitis  (Ve_ran)    -> Viêm da & Ve rận
  4. healthy     (Khoe_manh) -> Da khỏe mạnh
"""

from typing import Dict, Any

CORE_DISEASE_KEYS = ("ringworm", "demodicosis", "dermatitis", "healthy")

DISEASE_DATABASE: Dict[str, Dict[str, Any]] = {
    "ringworm": {
        "disease_key": "ringworm",
        "yolo_class": "Nam_da",
        "name_vi": "Bệnh nấm da",
        "name_en": "Ringworm (Dermatophytosis)",
        "cause": "Do vi nấm sợi (chủ yếu là Microsporum canis, Trichophyton mentagrophytes) xâm nhập và ký sinh tại lớp tế bào sừng của da, móng và thân lông.",
        "clinical_symptoms": [
            "Vùng tổn thương rụng lông hình tròn hoặc bầu dục giống đồng xu, viền đỏ hơi gồ cao.",
            "Bề mặt da đóng nhiều vảy gàu trắng hoặc xám tro.",
            "Ngứa ngáy khiến thú cưng gãi, cọ xát hoặc liếm liên tục.",
            "Sợi lông xung quanh khô giòn và dễ gãy sát gốc chân lông."
        ],
        "severity_level": "Trung bình",
        "severity_badge": "badge-warning",
        "is_zoonotic": True,
        "zoonotic_warning": "⚠️ Bệnh CÓ NGUY CƠ LÂY SANG NGƯỜI (đặc biệt trẻ nhỏ và người có da nhạy cảm). Cần cách ly ổ nằm và đeo găng tay y tế khi bôi thuốc!",
        "home_first_aid": [
            "Đeo vòng chống liếm (loa Elizabeth) ngay để ngăn phát tán bào tử nấm sang vùng da lành.",
            "Vệ sinh vùng tổn thương bằng nước muối sinh lý 0.9% hoặc dung dịch sát khuẩn Povidine pha loãng.",
            "Đeo găng tay y tế khi tiếp xúc và bôi thuốc cho thú cưng.",
            "Giặt sạch đệm ngủ, khử trùng chuồng nuôi và dụng cụ chăm sóc."
        ],
        "emergency_signs": [
            "Tổn thương nấm lan rộng trên 30% diện tích cơ thể.",
            "Vùng da chảy dịch mủ vàng, lở loét sâu do bội nhiễm vi khuẩn thứ phát.",
            "Thú cưng sốt cao trên 39.5°C, lờ đờ, bỏ ăn."
        ],
        "clinic_recommendations": [
            {
                "title": "Soi Tươi Vi Nấm và Đèn Wood",
                "icon": "🔬",
                "desc": "Soi mẫu da dưới kính hiển vi và chiếu đèn Wood huỳnh quang định danh chủng nấm.",
                "action_label": "Đặt lịch khám",
                "btn_key": "svc_ringworm_exam"
            },
            {
                "title": "Gói Tắm Trị Liệu Kháng Nấm",
                "icon": "🛁",
                "desc": "Tắm dược liệu Ketoconazole 2% kết hợp Chlorhexidine làm sạch vảy sừng và diệt bào tử nấm.",
                "action_label": "Đăng ký tắm trị liệu",
                "btn_key": "svc_ringworm_bath"
            }
        ]
    },
    "demodicosis": {
        "disease_key": "demodicosis",
        "yolo_class": "Ghe_da",
        "name_vi": "Bệnh ghẻ da",
        "name_en": "Demodicosis (Mange)",
        "cause": "Do ký sinh trùng ghẻ Demodex canis hoặc Sarcoptes scabiei đào hang và sinh sôi dày đặc trong nang lông, tuyến bã nhờn khi miễn dịch da suy giảm.",
        "clinical_symptoms": [
            "Rụng lông khởi phát quanh hốc mắt (hình kính râm), quanh mép miệng và kẽ chân.",
            "Bề mặt da dày cộm, sần sùi, tăng sắc tố chuyển màu xám đen (sạm da).",
            "Da tiết dịch nhờn rít kèm mùi hôi tanh đặc trưng.",
            "Ngứa ngáy dữ dội làm trầy xước và chảy máu biểu bì."
        ],
        "severity_level": "Nguy hiểm",
        "severity_badge": "badge-danger",
        "is_zoonotic": False,
        "zoonotic_warning": "Ghẻ Demodex đặc hiệu theo loài nên ít lây sang người, nhưng thể ghẻ Sarcoptic có thể gây ngứa nhẹ khi tiếp xúc gần.",
        "home_first_aid": [
            "Bổ sung dinh dưỡng giàu Omega-3, Vitamin E và Kẽm để nâng cao miễn dịch da.",
            "Tuyệt đối không tự ý dùng thuốc bôi chứa Corticoid vì làm ghẻ bùng phát nặng hơn.",
            "Cắt ngắn móng chân và đeo loa bảo vệ tránh thú cưng cào rách da mặt."
        ],
        "emergency_signs": [
            "Ghẻ toàn thân lan kín cơ thể kèm sốt cao do viêm mô tế bào sâu.",
            "Da phù nề, chảy máu hoặc mủ vàng liên tục, hạch bạch huyết sưng to."
        ],
        "clinic_recommendations": [
            {
                "title": "Cạo Da Sâu Tìm Ký Sinh Trùng",
                "icon": "🔬",
                "desc": "Cạo da sâu đến mao mạch để xác định mật độ ghẻ Demodex sống dưới kính hiển vi.",
                "action_label": "Đặt lịch cạo da",
                "btn_key": "svc_demo_scraping"
            },
            {
                "title": "Phác Đồ Đặc Trị Isoxazoline",
                "icon": "💊",
                "desc": "Sử dụng viên nhai chuyên dụng (NexGard / Bravecto / Simparica) tiêu diệt sạch ghẻ nang lông.",
                "action_label": "Đặt lịch điều trị",
                "btn_key": "svc_demo_meds"
            }
        ]
    },
    "dermatitis": {
        "disease_key": "dermatitis",
        "yolo_class": "Ve_ran",
        "name_vi": "Viêm da & Ve rận",
        "name_en": "Dermatitis & Flea Allergy",
        "cause": "Do ngoại ký sinh trùng (ve chó, rận, bọ chét) cắn đốt gây phản ứng viêm da dị ứng cấp tính kết hợp bội nhiễm tụ cầu khuẩn (Staphylococcus).",
        "clinical_symptoms": [
            "Vùng da bụng, bẹn, gốc đuôi và cổ ửng đỏ rực, sưng nóng.",
            "Xuất hiện nhiều nốt mụn mủ trắng hoặc mảng trợt loét ướt rỉ dịch huyết thanh.",
            "Thú cưng liên tục liếm bàn chân, cắn gốc đuôi và gãi mạnh.",
            "Phát hiện ve rận sống hoặc hạt phân bọ chét màu nâu đen dưới chân lông."
        ],
        "severity_level": "Trung bình",
        "severity_badge": "badge-warning",
        "is_zoonotic": False,
        "zoonotic_warning": "Viêm da cơ địa không lây, tuy nhiên bọ chét và ve rận từ thú cưng có thể nhảy sang đốt người nếu không diệt trừ môi trường.",
        "home_first_aid": [
            "Tách bỏ ve rận bằng nhíp chuyên dụng và vệ sinh vết đốt bằng dung dịch sát khuẩn dịu nhẹ.",
            "Chườm mát bằng gạc thấm nước muối sinh lý 0.9% để làm dịu vùng da nóng đỏ.",
            "Tắm bằng sữa tắm kháng khuẩn dịu nhẹ có độ pH 6.5 - 7.5 cân bằng cho chó mèo."
        ],
        "emergency_signs": [
            "Mảng viêm loét ướt (Hot spot) lan nhanh và chảy dịch mủ diện rộng.",
            "Thú cưng thiếu máu, niêm mạc nhợt nhạt do mật độ ve rận ký sinh quá nhiều."
        ],
        "clinic_recommendations": [
            {
                "title": "Khám Viêm Da và Diệt Ký Sinh Trùng",
                "icon": "🩺",
                "desc": "Xét nghiệm tế bào học dịch tiết (Cytology) và xử lý triệt để ổ viêm da mủ, ve rận.",
                "action_label": "Đặt lịch khám",
                "btn_key": "svc_derm_exam"
            }
        ]
    },
    "healthy": {
        "disease_key": "healthy",
        "yolo_class": "Khoe_manh",
        "name_vi": "Da khỏe mạnh",
        "name_en": "Healthy Skin & Coat",
        "cause": "Sinh lý biểu bì bình thường. Không phát hiện dấu hiệu tổn thương, vi nấm hay ký sinh trùng trên bề mặt da và nang lông.",
        "clinical_symptoms": [
            "Bề mặt da mềm mại, hồng hào tự nhiên, không có vảy gàu hay mụn mủ.",
            "Lớp lông mọc đều đặn, bóng mượt, không có mảng rụng lông bất thường.",
            "Thú cưng sinh hoạt vui vẻ, không gãi ngứa hay liếm cắn da liên tục."
        ],
        "severity_level": "Bình thường",
        "severity_badge": "badge-success",
        "is_zoonotic": False,
        "zoonotic_warning": "An toàn tuyệt đối. Thú cưng hoàn toàn khỏe mạnh, không có nguy cơ lây nhiễm.",
        "home_first_aid": [
            "Duy trì chế độ dinh dưỡng giàu Omega-3, Omega-6 và Kẽm giúp da lông bóng khỏe.",
            "Chải lông định kỳ 2 - 3 lần/tuần và sấy khô kỹ sau mỗi lần tắm.",
            "Nhỏ gáy hoặc uống thuốc phòng ngừa ve rận, bọ chét định kỳ hàng tháng."
        ],
        "emergency_signs": [
            "Hiện tại không có dấu hiệu bất thường. Tiếp tục duy trì lịch chăm sóc định kỳ."
        ],
        "clinic_recommendations": [
            {
                "title": "Gói Kiểm Tra Sức Khỏe và Phòng Ve Rận",
                "icon": "✨",
                "desc": "Thăm khám định kỳ, vệ sinh tai, cắt móng và nhỏ gáy phòng ký sinh trùng.",
                "action_label": "Đặt lịch chăm sóc",
                "btn_key": "svc_spa_grooming"
            }
        ]
    }
}


def normalize_disease_key(raw_key: str, raw_name: str = "") -> str:
    """
    Chuẩn hóa mọi biến thể mã bệnh hoặc tên bệnh về đúng 4 class cốt lõi:
    'ringworm' | 'demodicosis' | 'dermatitis' | 'healthy'
    """
    k = (raw_key or "").lower().strip()
    n = (raw_name or "").lower().strip()

    if k in CORE_DISEASE_KEYS:
        # Khắc phục trường hợp bản ghi cũ bị lệch giữa disease_key='healthy' và tên 'Nhiễm nấm da'
        if k == "healthy" and ("nấm" in n or "ringworm" in n):
            return "ringworm"
        return k

    combined = f"{k} {n}"
    if any(w in combined for w in ["ringworm", "nam_da", "nấm"]):
        return "ringworm"
    if any(w in combined for w in ["demodicosis", "demodex", "ghe_da", "ghẻ", "mange"]):
        return "demodicosis"
    if any(w in combined for w in ["dermatitis", "ve_ran", "viêm da", "ve rận", "ve ghẻ", "dị ứng"]):
        return "dermatitis"
    return "healthy"


def get_disease_info(disease_key: str = "healthy") -> Dict[str, Any]:
    """Lấy dữ liệu chuẩn của 1 trong 4 nhóm bệnh cốt lõi."""
    norm_key = normalize_disease_key(disease_key)
    return DISEASE_DATABASE.get(norm_key, DISEASE_DATABASE["healthy"])
