"""
PawDerm AI - Dịch vụ Quản lý Đặt Lịch Khám, Bốc Số Thứ Tự (STT) & Thanh Toán VietQR Tự Động
Quản lý lịch hẹn khám tại Bệnh viện Thú Y PawDerm:
1. Khách hàng đặt lịch khám (ngày, giờ, dịch vụ, thú cưng, đính kèm kết quả chẩn đoán AI).
2. Tự động cấp Số thứ tự bốc số (queue_number / queue_code: STT-01, STT-02...) theo từng ca trực.
3. Tạo mã VietQR thanh toán thời gian thực với hạn 10 phút.
4. Bác sĩ thú y trực quan hóa hàng đợi khám bệnh:
   - Biết chính xác thú cưng nào tới trước, thú cưng nào tới sau theo số thứ tự bốc số.
   - Hiển thị trực tiếp ảnh tổn thương da và kết quả chẩn đoán AI mà khách hàng đã quét.
   - Thao tác gọi số khám (in_progress), hội chẩn đối chiếu kết quả AI và hoàn tất ca khám.
5. Theo dõi dòng tiền bởi Quản trị viên (Admin).
"""

import os
import re
import json
import time
import uuid
import urllib.parse
from datetime import datetime, timedelta, timezone
from typing import Dict, Any, List, Optional
from app.database.supabase_service import get_supabase_client
from app.core.media import media_path, is_diagnosis_id, is_inline_or_media
from app.core.config import (
    VIETQR_BANK_ID,
    VIETQR_ACCOUNT_NO,
    VIETQR_ACCOUNT_NAME,
    PAYMENT_TIMEOUT_MINUTES,
    PAYMENT_TEST_AMOUNT
)

APPOINTMENTS_FILE = os.path.join(os.path.dirname(__file__), "..", "data", "appointments_store.json")
# Bản sao dự phòng các khoản chuyển khoản SePay chưa ghép được vào lịch hẹn nào
UNMATCHED_PAYMENTS_FILE = os.path.join(os.path.dirname(__file__), "..", "data", "unmatched_payments.json")

# Lý do admin xác nhận thanh toán thủ công (ghi vào payment_method để hiện trên biên lai / CSV)
MANUAL_PAYMENT_REASONS = {
    "cash": "Tiền mặt tại quầy",
    "wrong_memo": "Chuyển khoản sai nội dung (đã đối chiếu sao kê)",
    "not_received": "Chuyển khoản đúng nhưng SePay chưa ghi nhận (đã đối chiếu sao kê)",
}

# Thứ tự ưu tiên sắp xếp 4 ca khám trong ngày
SLOT_ORDER = {
    "08:00 - 09:30": 1,
    "09:30 - 11:00": 2,
    "14:00 - 15:30": 3,
    "15:30 - 17:00": 4
}


# Các trường hồ sơ khám mở rộng KHÔNG có cột riêng trên bảng public.appointments.
# Chúng được gói vào một cột JSONB duy nhất `exam_record` khi đồng bộ Supabase và
# được bung ra lại khi đọc -> không mất dữ liệu khám/ảnh AI sau khi tải lại trang.
EXAM_RECORD_KEYS = (
    "doctor_id", "pet_id",
    "severity_level", "clinical_tests", "doctor_prescription_notes", "review_status",
    "exam",  # hồ sơ khám chi tiết: hỏi bệnh, sinh hiệu, tổn thương, xét nghiệm, đơn thuốc, tái khám...
    "called_at", "confirmed_at", "completed_at", "no_show_at", "cancel_reason",
    "ai_disease_name", "ai_confidence", "ai_image_url", "ai_probabilities", "ai_severity",
)

# Trạng thái hợp lệ của một ca khám
VALID_STATUSES = ("pending", "in_progress", "confirmed", "completed", "cancelled", "no_show")

_UUID_RE = re.compile(r"^[0-9a-fA-F]{8}-[0-9a-fA-F]{4}-[0-9a-fA-F]{4}-[0-9a-fA-F]{4}-[0-9a-fA-F]{12}$")


class AppointmentService:
    # Cờ: bảng Supabase chưa có cột exam_record (chưa chạy migration) -> chỉ lưu bản đầy đủ ở JSON cục bộ
    _exam_col_missing = False

    HOSPITAL_ADDRESS = "1A Lê Thị Xuyến, quận Thanh Khuê, Đà Nẵng"
    HOSPITAL_PHONE = "0795477302"
    HOSPITAL_HOURS = "8h-17h"
    
    # 4 mốc khung giờ khám bệnh viện chuẩn
    TIME_SLOTS = [
        "08:00 - 09:30",
        "09:30 - 11:00",
        "14:00 - 15:30",
        "15:30 - 17:00"
    ]
    
    # Giới hạn số người đặt tối đa cho mỗi khung giờ khám
    MAX_SLOT_CAPACITY = 12

    # Bảng giá dịch vụ khám bệnh viện PawDerm
    # Gói khám đang bán (tên phải trùng SERVICES ở frontend/src/components/customer/BookingTab.jsx)
    SERVICE_GENERAL = "Khám da liễu tổng quát (đối chiếu kết quả AI)"
    SERVICE_PRICING = {
        SERVICE_GENERAL: 200000,
        "Khám chuyên sâu và soi tươi tìm nấm, ghẻ": 350000,
        "Khám và xử lý viêm da cấp, dị ứng": 300000,
        "Tái khám theo hẹn của bác sĩ": 150000,
        # Tương thích ngược các lịch cũ
        "Khám chuyên sâu & soi tươi tìm nấm, ghẻ": 350000,
        "Khám & xử lý viêm da cấp, dị ứng": 300000,
        "Khám da liễu chuyên sâu & soi tươi vi nấm": 350000,
        "Khám sơ bộ & tư vấn sau chẩn đoán AI": 200000,
        "Xử lý viêm da cấp tính & dị ứng ngoài da": 300000,
        "Tái khám & điều chỉnh phác đồ da liễu": 150000,
        "Khám da liễu chuyên sâu & Soi tươi vi nấm": 350000,
        "Khám sơ bộ & Hội chẩn sau kết quả AI": 200000,
        "Cấp cứu viêm da lở loét & Dị ứng cấp": 300000,
        "Tái khám & Đánh giá tiến độ hồi phục": 150000
    }
    DEFAULT_SERVICE_PRICE = 200000

    @classmethod
    def _ensure_dir(cls):
        os.makedirs(os.path.dirname(APPOINTMENTS_FILE), exist_ok=True)

    @classmethod
    def _normalize_item(cls, item: Dict[str, Any], all_items: List[Dict[str, Any]]) -> Dict[str, Any]:
        """Chuẩn hóa dữ liệu lịch hẹn, đảm bảo luôn có số thứ tự bốc số STT."""
        if not item.get("queue_number"):
            # Tự động gán STT dựa theo thứ tự tạo trong cùng ca khám
            same_slot = [
                a for a in all_items
                if a.get("appointment_date") == item.get("appointment_date")
                and a.get("appointment_time") == item.get("appointment_time")
            ]
            same_slot_sorted = sorted(same_slot, key=lambda x: x.get("created_at") or "")
            try:
                idx = same_slot_sorted.index(item) + 1
            except ValueError:
                idx = 1
            item["queue_number"] = idx
            item["queue_code"] = f"STT-{idx:02d}"
        elif not item.get("queue_code"):
            item["queue_code"] = f"STT-{item['queue_number']:02d}"

        # Ảnh AI đính kèm: đã có mã hồ sơ AI thì luôn lấy ảnh từ hồ sơ gốc qua /api/media
        # (lịch cũ có thể còn bản sao base64 trong exam_record -> không gửi kèm nữa)
        if is_diagnosis_id(item.get("ai_diagnosis_id")) and (
                not item.get("ai_image_url") or is_inline_or_media(item.get("ai_image_url"))):
            item["ai_image_url"] = media_path(item.get("ai_diagnosis_id"))

        # Đảm bảo trường AI luôn tồn tại
        if "ai_disease_name" not in item:
            item["ai_disease_name"] = ""
        if "ai_confidence" not in item:
            item["ai_confidence"] = 0.0
        if "ai_image_url" not in item:
            item["ai_image_url"] = ""
        if "ai_probabilities" not in item:
            item["ai_probabilities"] = []

        # Đảm bảo số tiền và mã VietQR luôn khớp với gói dịch vụ đã chọn
        # (bảng Supabase không lưu payment_qr_url, NUMERIC có thể trả về float)
        try:
            amount = int(float(item.get("payment_amount") or 0))
        except (TypeError, ValueError):
            amount = 0
        if amount <= 0:
            amount = cls.SERVICE_PRICING.get(item.get("service_title"), cls.DEFAULT_SERVICE_PRICE)
        item["payment_amount"] = amount
        memo = item.get("payment_memo") or f"PAWDERM {item.get('id')}"
        item["payment_memo"] = memo
        item["payment_qr_url"] = cls.generate_vietqr_url(amount, memo)
        item["qr_amount"] = cls.qr_amount(amount)
        item["is_test_payment"] = PAYMENT_TEST_AMOUNT > 0
        item["bank_info"] = cls.bank_info()

        # Hạn thanh toán QR (bảng Supabase không có cột này -> tính từ created_at + 10 phút)
        deadline = cls._payment_deadline(item)
        if deadline:
            item["payment_qr_expires_at"] = deadline.isoformat()
        item["remaining_seconds"] = (
            cls._remaining_seconds(item) if item.get("payment_status") == "pending_payment" else 0
        )

        return item

    @staticmethod
    def _parse_dt(value: Any) -> Optional[datetime]:
        """Đọc chuỗi thời gian ISO (có/không múi giờ, số lẻ giây bất kỳ) thành datetime có múi giờ."""
        if not value:
            return None
        raw = str(value).strip().replace(" ", "T").replace("Z", "+00:00")
        # Chuẩn hóa phần lẻ giây về 6 chữ số (Supabase có thể trả 1-6 chữ số)
        m = re.match(r"^(.*T\d{2}:\d{2}:\d{2})(\.\d+)?(.*)$", raw)
        if m:
            frac = (m.group(2) or "")[1:7].ljust(6, "0") if m.group(2) else ""
            raw = m.group(1) + (f".{frac}" if frac else "") + m.group(3)
        try:
            dt = datetime.fromisoformat(raw)
        except ValueError:
            return None
        if dt.tzinfo is None:
            # Thời gian không kèm múi giờ do máy chủ tự ghi bằng datetime.now() -> giờ địa phương máy chủ
            dt = dt.astimezone()
        return dt

    @classmethod
    def _payment_deadline(cls, item: Dict[str, Any]) -> Optional[datetime]:
        """Thời điểm hết hạn thanh toán: ưu tiên payment_qr_expires_at, nếu thiếu thì created_at + 10 phút."""
        exp = cls._parse_dt(item.get("payment_qr_expires_at"))
        if exp:
            return exp
        created = cls._parse_dt(item.get("created_at"))
        if created:
            return created + timedelta(minutes=PAYMENT_TIMEOUT_MINUTES)
        return None

    @classmethod
    def _remaining_seconds(cls, item: Dict[str, Any]) -> int:
        """Số giây còn lại để thanh toán QR (0 nếu đã hết hạn)."""
        deadline = cls._payment_deadline(item)
        if not deadline:
            return PAYMENT_TIMEOUT_MINUTES * 60
        return max(0, int((deadline - datetime.now(timezone.utc)).total_seconds()))

    @classmethod
    def _auto_cancel_expired(cls, data: List[Dict[str, Any]]) -> List[Dict[str, Any]]:
        """
        Tự động HỦY các lịch chưa thanh toán sau 10 phút:
        payment_status -> 'expired', status -> 'cancelled', giải phóng chỗ trong khung giờ.
        Trả về danh sách bản ghi vừa thay đổi để đồng bộ lên Supabase.
        """
        changed = []
        for item in data:
            if item.get("payment_status") == "paid" or item.get("status") == "cancelled":
                continue
            overdue = item.get("payment_status") == "expired" or (
                item.get("payment_status") == "pending_payment" and cls._remaining_seconds(item) <= 0
            )
            if overdue:
                item["payment_status"] = "expired"
                item["status"] = "cancelled"
                item["remaining_seconds"] = 0
                item["cancel_reason"] = "Tự động hủy do quá 10 phút chưa thanh toán"
                changed.append(item)
        return changed

    @classmethod
    def _load_data(cls) -> List[Dict[str, Any]]:
        """Ưu tiên đọc trực tiếp từ bảng public.appointments trên Supabase để đồng bộ 100% với Web & Admin."""
        try:
            client = get_supabase_client()
            if client:
                res = client.table("appointments").select("*").order("created_at", desc=True).execute()
                if isinstance(res.data, list):
                    data = res.data
                    local_by_id = {str(a.get("id")): a for a in cls._read_local_file()}
                    for item in data:
                        cls._unpack_exam_record(item, local_by_id.get(str(item.get("id"))))
                        cls._normalize_item(item, data)
                    for item in cls._auto_cancel_expired(data):
                        cls._sync_appointment_to_supabase(item)
                    return data
        except Exception as e:
            print("Ghi chú fallback đọc appointments_store.json:", e)

        cls._ensure_dir()
        if os.path.exists(APPOINTMENTS_FILE):
            try:
                with open(APPOINTMENTS_FILE, "r", encoding="utf-8") as f:
                    data = json.load(f)
                    if isinstance(data, list):
                        for item in data:
                            cls._normalize_item(item, data)
                        if cls._auto_cancel_expired(data):
                            cls._save_data(data)
                        return data
            except Exception as e:
                print("Lỗi đọc appointments_store.json:", e)
        return []

    @classmethod
    def _read_local_file(cls) -> List[Dict[str, Any]]:
        """Đọc thô appointments_store.json (bản sao đầy đủ các trường khám mở rộng)."""
        try:
            if os.path.exists(APPOINTMENTS_FILE):
                with open(APPOINTMENTS_FILE, "r", encoding="utf-8") as f:
                    raw = json.load(f)
                    return raw if isinstance(raw, list) else []
        except Exception:
            pass
        return []

    @staticmethod
    def _is_empty(value: Any) -> bool:
        return value is None or value == "" or value == [] or value == {} or value == 0 or value == 0.0

    @classmethod
    def _unpack_exam_record(cls, item: Dict[str, Any], local_item: Optional[Dict[str, Any]] = None) -> None:
        """
        Bung cột JSONB exam_record (Supabase) ra các trường phẳng của lịch hẹn.
        Nếu DB chưa có cột này thì lấy bổ sung từ bản sao JSON cục bộ.
        """
        rec = item.pop("exam_record", None)
        if isinstance(rec, str):
            try:
                rec = json.loads(rec)
            except Exception:
                rec = None
        for source in (rec if isinstance(rec, dict) else None, local_item):
            if not source:
                continue
            for key in EXAM_RECORD_KEYS:
                if key in source and cls._is_empty(item.get(key)) and not cls._is_empty(source.get(key)):
                    item[key] = source[key]

    @classmethod
    def _save_data(cls, data: List[Dict[str, Any]]):
        cls._ensure_dir()
        try:
            with open(APPOINTMENTS_FILE, "w", encoding="utf-8") as f:
                json.dump(data, f, ensure_ascii=False, indent=2)
        except Exception as e:
            print("Lỗi lưu appointments_store.json:", e)

    @classmethod
    def qr_amount(cls, amount: int) -> int:
        """Số tiền thực sự ghi trên mã QR (chế độ test PAYMENT_TEST_AMOUNT thay cho giá gói thật)."""
        return PAYMENT_TEST_AMOUNT if PAYMENT_TEST_AMOUNT > 0 else int(amount)

    @classmethod
    def generate_vietqr_url(cls, amount: int, memo: str) -> str:
        """
        Tạo ảnh mã VietQR qua dịch vụ QR của SePay (qr.sepay.vn).
        Hỗ trợ cả số tài khoản ảo SePay (VD: SEPxxxx) - với OCB, SePay CHỈ ghi nhận
        giao dịch chuyển vào tài khoản ảo, tiền vẫn về tài khoản OCB thật.
        """
        params = urllib.parse.urlencode({
            "acc": VIETQR_ACCOUNT_NO,
            "bank": VIETQR_BANK_ID,
            "amount": cls.qr_amount(amount),
            "des": memo,
            "template": "compact",
        }, quote_via=urllib.parse.quote)
        return f"https://qr.sepay.vn/img?{params}"

    @classmethod
    def bank_info(cls) -> Dict[str, str]:
        """Thông tin tài khoản nhận tiền hiện hành (lấy từ biến môi trường)."""
        return {
            "bank_id": VIETQR_BANK_ID,
            "account_no": VIETQR_ACCOUNT_NO,
            "account_name": VIETQR_ACCOUNT_NAME,
        }

    @classmethod
    def _is_active_booking(cls, item: Dict[str, Any]) -> bool:
        """
        Kiểm tra xem lịch hẹn có đang giữ chỗ khung giờ hay không.
        - Bị hủy (cancelled) -> Không giữ chỗ.
        - Đã thanh toán (paid) -> Giữ chỗ.
        - Đang chờ thanh toán nhưng đã quá hạn 10 phút (expired) -> Tự động giải phóng chỗ.
        """
        if item.get("status") == "cancelled":
            return False
        
        # Nếu đã thanh toán thành công -> Luôn giữ chỗ
        if item.get("payment_status") == "paid":
            return True

        # Nếu đã bị đánh dấu hết hạn
        if item.get("payment_status") == "expired":
            return False

        # Kiểm tra thời gian hết hạn của phiên QR (10 phút)
        if item.get("payment_status") == "pending_payment" and cls._remaining_seconds(item) <= 0:
            return False
        return True

    @classmethod
    def get_my_appointments(cls, user_id: str) -> List[Dict[str, Any]]:
        """Lấy danh sách lịch hẹn của một khách hàng thực tế và cập nhật trạng thái hết hạn tự động."""
        if not user_id:
            return []
        # _load_data() đã tự động hủy các lịch quá 10 phút chưa thanh toán
        data = cls._load_data()

        matched = [a for a in data if str(a.get("user_id")) == str(user_id)]
        matched.sort(key=lambda x: x.get("created_at", ""), reverse=True)
        cls._hydrate_ai(matched)
        return matched

    @classmethod
    def customer_notifications(cls, user_id: str, limit: int = 20) -> List[Dict[str, Any]]:
        """
        Thông báo tiến trình khám cho chủ nuôi, sinh từ chính lịch hẹn:
          - Bác sĩ gọi số (in_progress)  -> "Đến lượt khám" (mời vào phòng khám)
          - Bác sĩ hoàn tất ca khám      -> "Đã có kết quả khám" (xem ở mục Lịch hẹn và kết quả khám)
          - Vắng mặt khi gọi số (no_show) -> "Bạn đã lỡ lượt gọi"
        id gắn với thời điểm sự kiện nên mỗi lần gọi lại là một thông báo mới.
        """
        if not user_id:
            return []
        out: List[Dict[str, Any]] = []
        today_vn = datetime.now(timezone(timedelta(hours=7))).strftime("%Y-%m-%d")
        for a in cls._load_data():
            if str(a.get("user_id")) != str(user_id):
                continue
            status = a.get("status")
            stt = a.get("queue_code") or "STT"
            pet = a.get("pet_name") or "bé cưng"
            slot = f"{a.get('appointment_time') or ''}".strip()
            # Chỉ nhắc "đến lượt khám" cho lịch của hôm nay (bỏ qua ca cũ bị bỏ dở)
            if status == "in_progress" and a.get("called_at") and a.get("appointment_date") == today_vn:
                out.append({
                    "id": f"called-{a['id']}-{a['called_at']}",
                    "type": "warning",
                    "kind": "called",
                    "title": f"📢 Đến lượt khám: {stt}",
                    "message": f"Mời chủ nuôi đưa bé {pet} vào phòng khám ngay (ca {slot}).",
                    "created_at": a["called_at"],
                })
            elif status in ("completed", "confirmed") and (a.get("completed_at") or a.get("confirmed_at")):
                at = a.get("completed_at") or a.get("confirmed_at")
                diag = a.get("doctor_pre_diagnosis") or "xem chi tiết"
                follow = (a.get("exam") or {}).get("follow_up_date")
                extra = f" Hẹn tái khám {follow[8:10]}/{follow[5:7]}/{follow[:4]}." if follow and len(follow) >= 10 else ""
                out.append({
                    "id": f"done-{a['id']}-{at}",
                    "type": "success",
                    "kind": "completed",
                    "title": f"Đã có kết quả khám của bé {pet}",
                    "message": f"Bác sĩ kết luận: {diag}. Xem đơn thuốc và in phiếu tại mục Lịch hẹn và kết quả khám.{extra}",
                    "created_at": at,
                })
            elif status == "no_show" and a.get("no_show_at"):
                out.append({
                    "id": f"noshow-{a['id']}-{a['no_show_at']}",
                    "type": "warning",
                    "kind": "no_show",
                    "title": f"Bạn đã lỡ lượt gọi {stt}",
                    "message": f"Bé {pet} chưa có mặt khi bác sĩ gọi số. Vui lòng báo quầy tiếp đón để được gọi lại.",
                    "created_at": a["no_show_at"],
                })
        def _ts(n: Dict[str, Any]) -> float:
            # Dữ liệu cũ có thể lưu giờ không kèm múi giờ -> coi là giờ Việt Nam
            try:
                dt = datetime.fromisoformat(str(n.get("created_at") or ""))
                if dt.tzinfo is None:
                    dt = dt.replace(tzinfo=timezone(timedelta(hours=7)))
                return dt.timestamp()
            except ValueError:
                return 0.0
        out.sort(key=_ts, reverse=True)
        return out[:limit]

    @classmethod
    def get_doctor_appointments(
        cls,
        date: Optional[str] = None,
        time_slot: Optional[str] = None,
        status: Optional[str] = None
    ) -> List[Dict[str, Any]]:
        """
        Lấy danh sách lịch hẹn để Bác sĩ xem và khám sơ bộ.
        SẮP XẾP CHUẨN Y KHOA:
        1. Ngày khám (appointment_date) gần nhất trước.
        2. Khung giờ khám (appointment_time) theo ca sáng -> ca chiều.
        3. Thứ tự bốc số STT (queue_number): STT-01 -> STT-02 -> STT-03 (ai tới trước lên trước).
        """
        # Chỉ đưa các lịch hẹn ĐÃ THANH TOÁN (và chưa hủy) vào hàng đợi của Bác sĩ
        data = [a for a in cls._load_data() if a.get("payment_status") == "paid" and a.get("status") != "cancelled"]
        today_str = datetime.now(timezone(timedelta(hours=7))).strftime("%Y-%m-%d")  # ngày theo giờ Việt Nam
        
        # Lọc theo ngày:
        # - Khi chọn 'all': chỉ hiện từ hôm nay trở lên, hoặc các ca quá khứ đã khám xong (completed/confirmed)
        # - Khi chọn 1 ngày cụ thể (mặc định là hôm nay): lọc đúng ngày đó
        if date and date.strip() == "all":
            data = [
                a for a in data
                if (a.get("appointment_date") or "") >= today_str
                or a.get("status") in ("completed", "confirmed")
            ]
        elif date and date.strip():
            target_date = date.strip()
            data = [a for a in data if a.get("appointment_date") == target_date]

        # Lọc theo khung giờ nếu có
        if time_slot and time_slot.strip() and time_slot != "all":
            target_slot = time_slot.strip()
            data = [a for a in data if a.get("appointment_time") == target_slot]

        # Lọc theo trạng thái
        if status and status.strip() and status != "all":
            st = status.strip()
            if st == "paid":
                data = [a for a in data if a.get("payment_status") == "paid"]
            else:
                data = [a for a in data if a.get("status") == st]

        # Thuật toán sắp xếp thứ tự tới trước / tới sau
        def sort_key(item):
            d = item.get("appointment_date") or "9999-99-99"
            slot_idx = SLOT_ORDER.get(item.get("appointment_time"), 99)
            # Ca đang trong phòng khám (in_progress) ưu tiên hàng đầu trong ca
            status_weight = {"in_progress": 0, "pending": 1, "no_show": 2}.get(item.get("status"), 3)
            stt = item.get("queue_number") or 999
            return (d, slot_idx, status_weight, stt, item.get("created_at") or "")

        data.sort(key=sort_key)
        cls._hydrate_ai(data)
        return data

    @classmethod
    def get_doctor_queue_summary(cls, date: Optional[str] = None) -> Dict[str, Any]:
        """Thống kê hàng đợi bốc số dành cho Bác sĩ trực phòng khám (chỉ tính ca đã thanh toán)."""
        data = [a for a in cls._load_data() if a.get("payment_status") == "paid" and a.get("status") != "cancelled"]
        today_str = datetime.now(timezone(timedelta(hours=7))).strftime("%Y-%m-%d")  # ngày theo giờ Việt Nam

        if date and date.strip() == "all":
            day_items = [
                a for a in data
                if (a.get("appointment_date") or "") >= today_str
                or a.get("status") in ("completed", "confirmed")
            ]
            target_date = "all"
        else:
            target_date = date.strip() if date and date.strip() else today_str
            day_items = [a for a in data if a.get("appointment_date") == target_date]

        day_items.sort(key=lambda x: (SLOT_ORDER.get(x.get("appointment_time"), 99), x.get("queue_number", 999)))

        # Ca đang khám trong phòng (in_progress)
        in_progress_items = [a for a in day_items if a.get("status") == "in_progress"]
        current_calling = in_progress_items[0] if in_progress_items else None

        # Ca tiếp theo đang chờ đến lượt (pending)
        pending_items = [a for a in day_items if a.get("status") == "pending"]
        next_in_line = pending_items[0] if pending_items else None

        total_booked = len(day_items)
        paid_count = sum(1 for a in day_items if a.get("payment_status") == "paid")
        completed_count = sum(1 for a in day_items if a.get("status") in ["confirmed", "completed"])
        no_show_count = sum(1 for a in day_items if a.get("status") == "no_show")

        return {
            "no_show_count": no_show_count,
            "target_date": target_date,
            "total_booked": total_booked,
            "paid_count": paid_count,
            "waiting_count": len(pending_items),
            "in_progress_count": len(in_progress_items),
            "completed_count": completed_count,
            "current_calling": current_calling,
            "next_in_line": next_in_line
        }

    @classmethod
    def _parse_slot_minutes(cls, slot: str) -> tuple[int, int]:
        """Phân tách khung giờ 'HH:MM - HH:MM' thành số phút bắt đầu và kết thúc trong ngày."""
        try:
            parts = [p.strip() for p in slot.split("-")]
            sh, sm = [int(x) for x in parts[0].split(":")]
            eh, em = [int(x) for x in parts[1].split(":")]
            return (sh * 60 + sm, eh * 60 + em)
        except Exception:
            return (480, 570)

    @classmethod
    def _is_slot_past(cls, appointment_date: str, slot: str, now_dt: Optional[datetime] = None) -> bool:
        """
        Kiểm tra khung giờ khám trong ngày hôm nay đã qua giờ hay chưa.
        Ví dụ:
        - Hiện tại 09:30 hoặc 10:30 -> Khung '08:00 - 09:30' (kết thúc lúc 09:30 = 570 phút) đã qua giờ (is_past = True).
        - Tự động khóa các khung giờ đã qua và đẩy sang khung tiếp theo ('09:30 - 11:00').
        """
        now_dt = now_dt or datetime.now(timezone(timedelta(hours=7))).replace(tzinfo=None)
        today_str = now_dt.strftime("%Y-%m-%d")
        if appointment_date < today_str:
            return True
        if appointment_date > today_str:
            return False
        _, end_mins = cls._parse_slot_minutes(slot)
        current_mins = now_dt.hour * 60 + now_dt.minute
        return current_mins >= end_mins

    @classmethod
    def _next_queue_number(cls, data: List[Dict[str, Any]], appointment_date: str, slot: str) -> int:
        """STT tiếp theo của khung giờ = STT lớn nhất trong các lịch còn hiệu lực + 1."""
        max_stt = 0
        for a in data:
            if (
                a.get("appointment_date") == appointment_date
                and a.get("appointment_time") == slot
                and cls._is_active_booking(a)
            ):
                try:
                    q_num = int(a.get("queue_number") or 0)
                except (TypeError, ValueError):
                    q_num = 0
                max_stt = max(max_stt, q_num)
        return max_stt + 1

    @classmethod
    def get_slot_availability(cls, appointment_date: str) -> Dict[str, Any]:
        """Kiểm tra số người đã đặt, chỗ còn lại và trạng thái quá giờ cho 4 mốc giờ khám trong ngày."""
        data = cls._load_data()
        now_dt = datetime.now(timezone(timedelta(hours=7))).replace(tzinfo=None)
        slots_info = {}
        for slot in cls.TIME_SLOTS:
            booked = sum(
                1 for a in data
                if a.get("appointment_date") == appointment_date
                and a.get("appointment_time") == slot
                and cls._is_active_booking(a)
            )
            available = max(0, cls.MAX_SLOT_CAPACITY - booked)
            next_q = cls._next_queue_number(data, appointment_date, slot)
            is_full = booked >= cls.MAX_SLOT_CAPACITY
            is_past = cls._is_slot_past(appointment_date, slot, now_dt)
            start_mins, end_mins = cls._parse_slot_minutes(slot)
            slots_info[slot] = {
                "booked": booked,
                "max": cls.MAX_SLOT_CAPACITY,
                "available": available,
                "is_full": is_full,
                "is_past": is_past,
                "is_selectable": (not is_full) and (not is_past),
                "start_minutes": start_mins,
                "end_minutes": end_mins,
                "next_queue_number": next_q,
                "next_queue_code": f"STT-{next_q:02d}"
            }
        return slots_info

    @classmethod
    def create_appointment(cls, payload: Dict[str, Any]) -> Dict[str, Any]:
        """Khách hàng gửi yêu cầu đặt lịch khám tại Bệnh viện PawDerm và bốc số thứ tự STT."""
        now_dt = datetime.now(timezone(timedelta(hours=7))).replace(tzinfo=None)
        today_str = now_dt.strftime("%Y-%m-%d")
        app_date = (payload.get("appointment_date") or today_str).strip()
        
        # 1. Kiểm tra ngày hẹn: Chỉ cho phép đặt ngày hiện tại và tương lai
        if app_date < today_str:
            raise ValueError(f"Ngày hẹn khám ({app_date}) không thể là ngày trong quá khứ! Vui lòng chọn từ ngày hôm nay ({today_str}) trở đi.")

        # 2. Kiểm tra khung giờ: Không cho phép đặt khung giờ đã qua trong ngày hôm nay và giới hạn 12 người/slot
        app_time = (payload.get("appointment_time") or cls.TIME_SLOTS[0]).strip()
        if cls._is_slot_past(app_date, app_time, now_dt):
            raise ValueError(
                f"Khung giờ '{app_time}' ngày hôm nay ({app_date}) đã qua giờ nhận lịch (giờ hiện tại: {now_dt.strftime('%H:%M')}). "
                "Vui lòng chọn khung giờ tiếp theo hoặc đặt sang ngày mai!"
            )
        data = cls._load_data()
        
        booked_count = sum(
            1 for a in data
            if a.get("appointment_date") == app_date
            and a.get("appointment_time") == app_time
            and cls._is_active_booking(a)
        )
        if booked_count >= cls.MAX_SLOT_CAPACITY:
            raise ValueError(
                f"Khung giờ '{app_time}' ngày {app_date} đã đủ giới hạn {cls.MAX_SLOT_CAPACITY} người đặt. "
                "Vui lòng chọn khung giờ khác hoặc ngày khác!"
            )

        # 3. Tính số thứ tự bốc số (Queue Number) tăng dần trong khung giờ đó
        #    Chỉ tính các lịch còn hiệu lực (đã thanh toán / đang chờ thanh toán trong 10 phút),
        #    để lịch đã hủy hoặc hết hạn QR không làm số thứ tự bị nhảy cóc.
        queue_number = cls._next_queue_number(data, app_date, app_time)
        queue_code = f"STT-{queue_number:02d}"

        # Mã lịch theo ngày giờ Việt Nam: APT-YYYYMMDD-HHMMSS
        date_tag = now_dt.strftime('%Y%m%d')
        prefix = f"APT-{date_tag}-"
        # Đuôi mã = giờ-phút-giây tạo lịch (HHMMSS). Trùng giây thì chờ sang giây kế tiếp thật
        # (không "mượn trước" số của tương lai), nên mã luôn đi sau đồng hồ và mã của lịch đã xóa
        # không bao giờ bị cấp lại (tránh SePay ghép nhầm khoản chuyển muộn của lịch cũ vào lịch mới).
        existing_ids = {str(a.get("id")) for a in data}
        new_id = f"{prefix}{now_dt.strftime('%H%M%S')}"
        while new_id in existing_ids:
            time.sleep(0.25)
            new_id = f"{prefix}{datetime.now(timezone(timedelta(hours=7))).strftime('%H%M%S')}"
        service_title = payload.get("service_title") or cls.SERVICE_GENERAL
        if service_title not in cls.SERVICE_PRICING:
            raise ValueError("Gói dịch vụ khám không hợp lệ! Vui lòng chọn lại gói khám.")
        # Giá luôn do máy chủ quyết định theo gói dịch vụ (không tin số tiền client gửi lên)
        payment_amount = cls.SERVICE_PRICING[service_title]
        payment_memo = f"PAWDERM {new_id}"
        
        # Thời hạn thanh toán QR mặc định là 10 phút (lưu kèm múi giờ để tránh lệch UTC / UTC+7)
        created_at = datetime.now(timezone.utc)
        expires_at = created_at + timedelta(minutes=PAYMENT_TIMEOUT_MINUTES)
        vietqr_url = cls.generate_vietqr_url(payment_amount, payment_memo)

        # 4. Thu thập dữ liệu chẩn đoán AI gắn kèm (nếu khách chuyển từ quét AI sang)
        ai_diag_id = str(payload.get("ai_diagnosis_id") or payload.get("diagnosis_id") or "").strip()
        ai_disease_name = str(payload.get("ai_disease_name") or payload.get("disease_name") or "").strip()
        ai_confidence = float(payload.get("ai_confidence") or 0.0)
        ai_image_url = str(payload.get("ai_image_url") or payload.get("image_url") or "").strip()
        ai_probabilities = payload.get("ai_probabilities") or []
        ai_severity = str(payload.get("ai_severity") or payload.get("severity_level") or "").strip()

        # Nếu chưa có nhưng có pet_id, thử tìm bệnh án AI gần nhất của bé
        if not ai_disease_name and payload.get("pet_id"):
            try:
                from app.database.supabase_service import SupabaseService
                hist = SupabaseService.get_diagnosis_history(pet_id=payload.get("pet_id"))
                if hist and len(hist) > 0:
                    latest = hist[0]
                    ai_diag_id = str(latest.get("id") or "")
                    ai_disease_name = str(latest.get("disease_name_vi") or "")
                    ai_confidence = float(latest.get("confidence") or 0.0)
                    ai_image_url = str(latest.get("image_url") or "")
                    ai_probabilities = latest.get("probabilities") or []
                    ai_severity = str(latest.get("severity") or "")
            except Exception:
                pass

        new_item = {
            "id": new_id,
            "queue_number": queue_number,
            "queue_code": queue_code,
            "user_id": payload.get("user_id") or str(uuid.uuid4()),
            "owner_name": payload.get("owner_name") or "Khách hàng",
            "phone": (payload.get("phone") or "").strip(),
            "pet_id": payload.get("pet_id") or "",
            "pet_name": payload.get("pet_name") or "Bé cưng",
            "pet_species": payload.get("pet_species") or "Chó / Mèo",
            "service_title": service_title,
            "appointment_date": app_date,
            "appointment_time": app_time,
            "hospital_address": cls.HOSPITAL_ADDRESS,
            "hospital_phone": cls.HOSPITAL_PHONE,
            "hospital_hours": cls.HOSPITAL_HOURS,
            "notes": (payload.get("notes") or "").strip(),
            "status": "pending",  # pending | in_progress | confirmed | completed | cancelled
            "doctor_id": payload.get("doctor_id") or "",
            "doctor_name": payload.get("doctor_name") or "BS. CKII Nguyễn Thị Mai Hương",
            "doctor_pre_diagnosis": "",
            "severity_level": "Chờ bác sĩ tiếp nhận",
            "doctor_advice": "",
            "clinical_tests": [],
            "doctor_prescription_notes": "",
            "created_at": created_at.isoformat(),
            "confirmed_at": None,
            "called_at": None,
            "completed_at": None,
            # Kết quả AI chẩn đoán đính kèm
            "ai_diagnosis_id": ai_diag_id,
            "ai_disease_name": ai_disease_name,
            "ai_confidence": ai_confidence,
            "ai_image_url": ai_image_url,
            "ai_probabilities": ai_probabilities,
            "ai_severity": ai_severity,
            # Các trường thanh toán trực tuyến VietQR
            "payment_status": "pending_payment",  # pending_payment | paid | expired
            "payment_amount": payment_amount,
            "payment_memo": payment_memo,
            "payment_qr_url": vietqr_url,
            "qr_amount": cls.qr_amount(payment_amount),
            "is_test_payment": PAYMENT_TEST_AMOUNT > 0,
            "payment_qr_expires_at": expires_at.isoformat(),
            "remaining_seconds": PAYMENT_TIMEOUT_MINUTES * 60,
            "paid_at": None,
            "payment_method": "VietQR Online",
            "bank_info": {
                "bank_id": VIETQR_BANK_ID,
                "account_no": VIETQR_ACCOUNT_NO,
                "account_name": VIETQR_ACCOUNT_NAME
            }
        }

        data.insert(0, new_item)
        cls._save_data(data)
        cls._sync_appointment_to_supabase(new_item)
        return new_item

    @classmethod
    def _sync_appointment_to_supabase(cls, item: Dict[str, Any]) -> None:
        """Đồng bộ trực tiếp bản ghi lịch hẹn khám lên bảng public.appointments trên Supabase theo thời gian thực."""
        try:
            client = get_supabase_client()
            if not client or not item or not item.get("id"):
                return
            sup_payload = {
                "id": str(item.get("id")),
                "queue_number": int(item.get("queue_number") or 1),
                "queue_code": str(item.get("queue_code") or "STT-01"),
                "user_id": str(item.get("user_id") or ""),
                "owner_name": str(item.get("owner_name") or "Khách hàng"),
                "phone": str(item.get("phone") or ""),
                "pet_name": str(item.get("pet_name") or "Bé cưng"),
                "pet_species": str(item.get("pet_species") or "Chó / Mèo"),
                "service_title": str(item.get("service_title") or ""),
                "appointment_date": str(item.get("appointment_date") or ""),
                "appointment_time": str(item.get("appointment_time") or ""),
                "notes": str(item.get("notes") or ""),
                "status": str(item.get("status") or "pending"),
                "payment_status": str(item.get("payment_status") or "pending_payment"),
                "payment_amount": int(item.get("payment_amount") or cls.DEFAULT_SERVICE_PRICE),
                "payment_memo": str(item.get("payment_memo") or f"PAWDERM {item.get('id')}"),
                "paid_at": item.get("paid_at"),
                "doctor_name": str(item.get("doctor_name") or "BS. CKII Nguyễn Thị Mai Hương"),
                "doctor_pre_diagnosis": str(item.get("doctor_pre_diagnosis") or ""),
                "doctor_advice": str(item.get("doctor_advice") or ""),
                "ai_diagnosis_id": str(item.get("ai_diagnosis_id") or "")
            }
            # Gửi created_at (có múi giờ) để Supabase tính đúng hạn 10 phút
            created = cls._parse_dt(item.get("created_at"))
            if created:
                sup_payload["created_at"] = created.isoformat()
            if not cls._exam_col_missing:
                sup_payload["exam_record"] = {k: item.get(k) for k in EXAM_RECORD_KEYS if k in item}
                # Đã có mã hồ sơ AI -> không lưu bản sao ảnh (base64 ~200 KB) trong lịch hẹn, ảnh lấy từ hồ sơ gốc
                if is_diagnosis_id(item.get("ai_diagnosis_id")) and is_inline_or_media(item.get("ai_image_url")):
                    sup_payload["exam_record"].pop("ai_image_url", None)
            try:
                client.table("appointments").upsert(sup_payload, on_conflict="id").execute()
            except Exception as e_up:
                if "exam_record" in sup_payload and "exam_record" in str(e_up):
                    # Bảng chưa có cột exam_record -> lưu phần cốt lõi, hồ sơ khám đầy đủ vẫn nằm trong JSON cục bộ
                    cls._exam_col_missing = True
                    print("⚠️ Bảng appointments chưa có cột exam_record. Hãy chạy "
                          "backend/database/migrations/add_exam_record.sql trên Supabase.")
                    sup_payload.pop("exam_record", None)
                    client.table("appointments").upsert(sup_payload, on_conflict="id").execute()
                else:
                    raise
        except Exception as e:
            print("Ghi chú đồng bộ Supabase appointments:", e)

    @classmethod
    def get_payment_status(cls, appointment_id: str) -> Optional[Dict[str, Any]]:
        """Kiểm tra trạng thái thanh toán thời gian thực và thời gian còn lại của phiên QR (đếm ngược)."""
        data = cls._load_data()
        target = None
        for item in data:
            if item.get("id") == appointment_id:
                target = item
                break
        if not target:
            return None

        # _load_data() đã tự hủy lịch quá hạn -> chỉ cần đọc lại trạng thái
        current_payment_status = target.get("payment_status", "pending_payment")
        is_expired = current_payment_status == "expired"
        is_cancelled = target.get("status") == "cancelled"
        remaining_seconds = (
            cls._remaining_seconds(target)
            if current_payment_status == "pending_payment" and not is_cancelled
            else 0
        )

        return {
            "is_cancelled": is_cancelled,
            "cancel_reason": target.get("cancel_reason", ""),
            "appointment_id": appointment_id,
            "queue_number": target.get("queue_number", 1),
            "queue_code": target.get("queue_code", "STT-01"),
            "payment_status": current_payment_status,
            "status": target.get("status"),
            "remaining_seconds": remaining_seconds,
            "is_expired": is_expired,
            "payment_amount": target.get("payment_amount", cls.DEFAULT_SERVICE_PRICE),
            "payment_qr_url": target.get("payment_qr_url"),
            "qr_amount": target.get("qr_amount"),
            "is_test_payment": target.get("is_test_payment", False),
            "payment_qr_expires_at": target.get("payment_qr_expires_at"),
            "paid_at": target.get("paid_at"),
            "payment_memo": target.get("payment_memo", f"PAWDERM {appointment_id}"),
            "pet_name": target.get("pet_name"),
            "service_title": target.get("service_title"),
            "appointment_date": target.get("appointment_date"),
            "appointment_time": target.get("appointment_time"),
            "bank_info": target.get("bank_info", {
                "bank_id": VIETQR_BANK_ID,
                "account_no": VIETQR_ACCOUNT_NO,
                "account_name": VIETQR_ACCOUNT_NAME
            })
        }

    @classmethod
    def regenerate_payment_qr(cls, appointment_id: str) -> Optional[Dict[str, Any]]:
        """
        Lấy lại mã VietQR của lịch hẹn còn trong hạn 10 phút (KHÔNG gia hạn thêm).
        Lịch đã quá hạn sẽ bị tự động hủy -> khách phải đặt lịch mới.
        """
        data = cls._load_data()
        target = None
        for item in data:
            if item.get("id") == appointment_id:
                target = item
                break
        if not target:
            return None

        if target.get("payment_status") == "paid":
            return target
        if target.get("status") == "cancelled" or target.get("payment_status") == "expired":
            raise ValueError("Lịch hẹn đã bị hủy do quá 10 phút chưa thanh toán. Vui lòng đặt lịch mới!")

        # Mã QR luôn được dựng lại từ đúng số tiền của gói dịch vụ trong _normalize_item
        return target

    @classmethod
    def confirm_payment(cls, appointment_id: str, method: str = "VietQR Online") -> Optional[Dict[str, Any]]:
        """
        Xác nhận thanh toán thành công:
        - Tự động chuyển payment_status sang 'paid'.
        - Lưu thời gian thanh toán paid_at.
        - Khách hàng và Bác sĩ nhận được trạng thái Đã Thanh Toán ngay lập tức.
        """
        data = cls._load_data()
        target = None
        for item in data:
            if item.get("id") == appointment_id:
                target = item
                break
        if not target:
            return None
        if target.get("payment_status") == "paid":
            return target  # đã thanh toán rồi (SePay gửi lại webhook / admin bấm 2 lần)

        # Lịch đã bị hủy (hết hạn QR / khách tự hủy) mà tiền về muộn: mở lại lịch nếu còn hợp lệ,
        # tránh trạng thái "đã thu tiền nhưng ca khám đã hủy" (có doanh thu mà không vào hàng đợi bác sĩ).
        if target.get("status") == "cancelled":
            today_vn = datetime.now(timezone(timedelta(hours=7))).strftime("%Y-%m-%d")
            app_date, slot = target.get("appointment_date"), target.get("appointment_time")
            if str(app_date or "") < today_vn:
                raise ValueError(f"Lịch hẹn #{appointment_id} đã qua ngày khám ({app_date}), không thể mở lại. "
                                 "Hãy hướng dẫn khách đặt lịch mới hoặc hoàn tiền.")
            booked = sum(1 for a in data if a is not target and a.get("appointment_date") == app_date
                         and a.get("appointment_time") == slot and cls._is_active_booking(a))
            if booked >= cls.MAX_SLOT_CAPACITY:
                raise ValueError(f"Ca {slot} ngày {app_date} đã đủ {cls.MAX_SLOT_CAPACITY} chỗ, không thể mở lại "
                                 f"lịch #{appointment_id}. Hãy đặt lịch mới cho khách ở ca khác hoặc hoàn tiền.")
            # Số thứ tự cũ có thể đã được cấp cho người khác -> cấp số mới
            q = cls._next_queue_number([a for a in data if a is not target], app_date, slot)
            target["queue_number"] = q
            target["queue_code"] = f"STT-{q:02d}"
            target["status"] = "pending"
            target["cancel_reason"] = ""

        target["payment_status"] = "paid"
        target["paid_at"] = datetime.now().isoformat()
        target["payment_method"] = method
        cls._save_data(data)
        cls._sync_appointment_to_supabase(target)
        return target

    # ------------------------------------------------------------------
    # Chuyển khoản SePay chưa ghép được vào lịch hẹn (để admin xử lý tay)
    # ------------------------------------------------------------------
    @staticmethod
    def _read_unmatched_file() -> List[Dict[str, Any]]:
        try:
            if os.path.exists(UNMATCHED_PAYMENTS_FILE):
                with open(UNMATCHED_PAYMENTS_FILE, "r", encoding="utf-8") as f:
                    return json.load(f)
        except Exception:
            pass
        return []

    @staticmethod
    def _write_unmatched_file(items: List[Dict[str, Any]]) -> None:
        try:
            os.makedirs(os.path.dirname(UNMATCHED_PAYMENTS_FILE), exist_ok=True)
            with open(UNMATCHED_PAYMENTS_FILE, "w", encoding="utf-8") as f:
                json.dump(items, f, ensure_ascii=False, indent=2)
        except Exception as e:
            print("Lỗi lưu unmatched_payments.json:", e)

    @classmethod
    def record_unmatched_payment(cls, payload: Dict[str, Any], reason: str, suggested_id: str = "") -> Dict[str, Any]:
        """Lưu một khoản tiền vào từ SePay mà hệ thống không tự ghép được (SePay gửi lại thì không tạo bản trùng)."""
        item = {
            "id": str(payload.get("id") or payload.get("referenceCode") or uuid.uuid4()),
            "gateway": str(payload.get("gateway") or ""),
            "account_number": str(payload.get("accountNumber") or payload.get("subAccount") or ""),
            "amount": int(payload.get("transferAmount") or 0),
            "content": str(payload.get("content") or payload.get("description") or ""),
            "reference_code": str(payload.get("referenceCode") or ""),
            "transaction_date": str(payload.get("transactionDate") or ""),
            "reason": reason,
            "suggested_appointment_id": suggested_id,
            "status": "unmatched",
            "resolved_appointment_id": "",
            "resolved_at": None,
            "created_at": datetime.now(timezone.utc).isoformat(),
        }
        items = cls._read_unmatched_file()
        if not any(x.get("id") == item["id"] for x in items):
            items.append(item)
            cls._write_unmatched_file(items)
        try:
            client = get_supabase_client()
            if client:
                client.table("unmatched_payments").upsert(item, on_conflict="id").execute()
        except Exception as e:
            print("Ghi chú lưu unmatched_payments lên Supabase (đã chạy migration chưa?):", e)
        return item

    @classmethod
    def list_unmatched_payments(cls) -> List[Dict[str, Any]]:
        """Danh sách khoản chuyển chưa khớp (ưu tiên Supabase, dự phòng file cục bộ)."""
        items = None
        try:
            client = get_supabase_client()
            if client:
                res = client.table("unmatched_payments").select("*").order("created_at", desc=True).execute()
                if isinstance(res.data, list):
                    items = res.data
        except Exception as e:
            print("Ghi chú đọc unmatched_payments:", e)
        if items is None:
            items = sorted(cls._read_unmatched_file(), key=lambda x: x.get("created_at") or "", reverse=True)
        return items

    @classmethod
    def _update_unmatched(cls, payment_id: str, changes: Dict[str, Any]) -> bool:
        found = False
        items = cls._read_unmatched_file()
        for x in items:
            if str(x.get("id")) == str(payment_id):
                x.update(changes)
                found = True
        if found:
            cls._write_unmatched_file(items)
        try:
            client = get_supabase_client()
            if client:
                res = client.table("unmatched_payments").update(changes).eq("id", payment_id).execute()
                found = found or bool(res.data)
        except Exception as e:
            print("Ghi chú cập nhật unmatched_payments:", e)
        return found

    @classmethod
    def assign_unmatched_payment(cls, payment_id: str, appointment_id: str) -> Dict[str, Any]:
        """Admin gán một khoản chuyển chưa khớp vào đúng lịch hẹn -> xác nhận thanh toán lịch đó."""
        pay = next((x for x in cls.list_unmatched_payments() if str(x.get("id")) == str(payment_id)), None)
        if not pay:
            raise ValueError("Không tìm thấy khoản chuyển khoản này!")
        if pay.get("status") != "unmatched":
            raise ValueError("Khoản chuyển khoản này đã được xử lý trước đó.")
        ref = pay.get("reference_code") or pay.get("id")
        updated = cls.confirm_payment(appointment_id, method=f"VietQR SePay (admin gán giao dịch {ref})")
        if not updated:
            raise ValueError(f"Không tìm thấy lịch hẹn #{appointment_id}!")
        cls._update_unmatched(payment_id, {
            "status": "resolved",
            "resolved_appointment_id": appointment_id,
            "resolved_at": datetime.now(timezone.utc).isoformat(),
        })
        return updated

    @classmethod
    def ignore_unmatched_payment(cls, payment_id: str) -> bool:
        """Đánh dấu khoản chuyển không liên quan đến lịch khám (vd: tiền vào khác)."""
        return cls._update_unmatched(payment_id, {"status": "ignored", "resolved_at": datetime.now(timezone.utc).isoformat()})

    @classmethod
    def call_patient(cls, appointment_id: str) -> Optional[Dict[str, Any]]:
        """Bác sĩ bấm gọi bệnh nhân vào phòng khám (chuyển sang in_progress)."""
        data = cls._load_data()
        target = None
        for item in data:
            if item.get("id") == appointment_id:
                target = item
                break
        if not target:
            return None

        if target.get("status") in ("completed", "cancelled"):
            return target
        target["status"] = "in_progress"
        target["called_at"] = datetime.now(timezone.utc).isoformat()
        cls._save_data(data)
        cls._sync_appointment_to_supabase(target)
        return target

    # ──────────────────────────────────────────────────────────────────────
    # LUỒNG DỮ LIỆU HÌNH ẢNH: nạp lại ảnh & kết quả AI từ diagnosis_records
    # ──────────────────────────────────────────────────────────────────────
    @classmethod
    def _hydrate_ai(cls, items: List[Dict[str, Any]]) -> None:
        """
        Bổ sung ảnh tổn thương + kết quả AI cho các lịch hẹn có ai_diagnosis_id nhưng thiếu dữ liệu
        (bảng appointments chỉ lưu khóa liên kết ai_diagnosis_id, ảnh gốc nằm ở diagnosis_records).
        """
        need = [
            a for a in items
            if a.get("ai_diagnosis_id") and (not a.get("ai_image_url") or not a.get("ai_disease_name"))
        ]
        ids = list({str(a["ai_diagnosis_id"]) for a in need if _UUID_RE.match(str(a["ai_diagnosis_id"]))})
        if not ids:
            return
        try:
            client = get_supabase_client()
            if not client:
                return
            res = client.table("diagnosis_records").select(
                "id, disease_name_vi, confidence, probabilities, severity, created_at"
            ).in_("id", ids).execute()
            by_id = {str(r.get("id")): r for r in (res.data or [])}
        except Exception as e:
            print("Ghi chú nạp ảnh AI cho lịch hẹn:", e)
            return
        for a in need:
            rec = by_id.get(str(a.get("ai_diagnosis_id")))
            if not rec:
                continue
            if not a.get("ai_image_url"):
                a["ai_image_url"] = media_path(rec.get("id"))
            if not a.get("ai_disease_name"):
                a["ai_disease_name"] = rec.get("disease_name_vi") or ""
            if not a.get("ai_confidence"):
                a["ai_confidence"] = rec.get("confidence") or 0.0
            if not a.get("ai_probabilities"):
                a["ai_probabilities"] = rec.get("probabilities") or []
            if not a.get("ai_severity"):
                a["ai_severity"] = rec.get("severity") or ""
            a["ai_scanned_at"] = rec.get("created_at")

    @classmethod
    def _find(cls, data: List[Dict[str, Any]], appointment_id: str) -> Optional[Dict[str, Any]]:
        return next((a for a in data if str(a.get("id")) == str(appointment_id)), None)

    @classmethod
    def get_appointment_detail(cls, appointment_id: str) -> Optional[Dict[str, Any]]:
        """
        Hồ sơ đầy đủ cho phòng khám của Bác sĩ:
        - Phiếu hẹn + ảnh/kết quả AI đính kèm.
        - Hồ sơ thú cưng (giống, tuổi, cân nặng, tiền sử).
        - Toàn bộ các lần chụp ảnh AI trước đây của bé (theo dõi diễn tiến tổn thương).
        - Các lần khám trước tại viện (tiền sử khám, chẩn đoán, đơn thuốc cũ).
        """
        data = cls._load_data()
        target = cls._find(data, appointment_id)
        if not target:
            return None
        cls._hydrate_ai([target])

        pet_profile: Dict[str, Any] = {}
        ai_history: List[Dict[str, Any]] = []
        try:
            client = get_supabase_client()
            if client:
                pet_id = str(target.get("pet_id") or "")
                q = client.table("pets").select("id, name, species, breed, age, weight, notes")
                if _UUID_RE.match(pet_id):
                    res = q.eq("id", pet_id).limit(1).execute()
                elif _UUID_RE.match(str(target.get("user_id") or "")):
                    res = q.eq("user_id", str(target.get("user_id"))).eq("name", str(target.get("pet_name") or "")).limit(1).execute()
                else:
                    res = None
                if res and res.data:
                    pet_profile = res.data[0]
                if pet_profile.get("id"):
                    hres = client.table("diagnosis_records").select(
                        "id, disease_name_vi, confidence, probabilities, severity, "
                        "clinical_notes, review_status, doctor_corrected_disease, created_at"
                    ).eq("pet_id", pet_profile["id"]).order("created_at", desc=True).limit(12).execute()
                    ai_history = hres.data or []
                    for h in ai_history:
                        h["image_url"] = media_path(h.get("id"))
        except Exception as e:
            print("Ghi chú tải hồ sơ thú cưng cho phòng khám:", e)

        # Nếu không có lịch sử AI trên DB nhưng phiếu có ảnh đính kèm -> vẫn hiển thị ảnh đó
        if not ai_history and target.get("ai_image_url"):
            ai_history = [{
                "id": target.get("ai_diagnosis_id") or "attached",
                "disease_name_vi": target.get("ai_disease_name"),
                "confidence": target.get("ai_confidence"),
                "probabilities": target.get("ai_probabilities") or [],
                "severity": target.get("ai_severity"),
                "image_url": target.get("ai_image_url"),
                "created_at": target.get("ai_scanned_at") or target.get("created_at"),
            }]

        pet_key = (str(target.get("user_id")), str(target.get("pet_name") or "").strip().lower())
        visit_history = [
            {
                "id": a.get("id"),
                "appointment_date": a.get("appointment_date"),
                "appointment_time": a.get("appointment_time"),
                "service_title": a.get("service_title"),
                "doctor_name": a.get("doctor_name"),
                "doctor_pre_diagnosis": a.get("doctor_pre_diagnosis"),
                "severity_level": a.get("severity_level"),
                "doctor_advice": a.get("doctor_advice"),
                "exam": a.get("exam") or {},
                "status": a.get("status"),
            }
            for a in data
            if str(a.get("id")) != str(appointment_id)
            and (str(a.get("user_id")), str(a.get("pet_name") or "").strip().lower()) == pet_key
            and a.get("doctor_pre_diagnosis")
        ]
        visit_history.sort(key=lambda x: x.get("appointment_date") or "", reverse=True)

        return {
            "appointment": target,
            "pet_profile": pet_profile,
            "ai_history": ai_history,
            "visit_history": visit_history,
        }

    @staticmethod
    def _prescription_text(prescriptions: Any) -> str:
        """Chuyển bảng đơn thuốc thành văn bản (giữ tương thích trường doctor_prescription_notes cũ)."""
        lines = []
        for i, p in enumerate(prescriptions or [], start=1):
            if not isinstance(p, dict) or not str(p.get("drug") or "").strip():
                continue
            parts = [str(p.get("drug")).strip()]
            for key in ("dosage", "usage"):
                if str(p.get(key) or "").strip():
                    parts.append(str(p.get(key)).strip())
            if str(p.get("days") or "").strip():
                parts.append(f"{p.get('days')} ngày")
            if str(p.get("quantity") or "").strip():
                parts.append(f"SL: {p.get('quantity')}")
            lines.append(f"{i}. " + " - ".join(parts))
        return "\n".join(lines)

    @classmethod
    def save_exam(cls, appointment_id: str, payload: Dict[str, Any]) -> Optional[Dict[str, Any]]:
        """
        Bác sĩ lưu hồ sơ khám (lưu nháp hoặc hoàn tất):
        - Hỏi bệnh, sinh hiệu, tổn thương, kết quả xét nghiệm, chẩn đoán, đơn thuốc, hẹn tái khám (exam).
        - Kết luận chính (doctor_pre_diagnosis), mức độ, lời dặn.
        - finalize=True: chốt ca khám (status = completed) và ghi nhận kết quả đối chiếu AI
          sang diagnosis_records để phục vụ học chủ động (Active Learning).
        """
        data = cls._load_data()
        target = cls._find(data, appointment_id)
        if not target:
            return None
        if target.get("status") == "cancelled":
            raise ValueError("Lịch hẹn đã bị hủy, không thể lưu hồ sơ khám!")

        finalize = bool(payload.get("finalize"))
        now_iso = datetime.now(timezone.utc).isoformat()
        exam = payload.get("exam") if isinstance(payload.get("exam"), dict) else {}

        target["doctor_id"] = payload.get("doctor_id") or target.get("doctor_id") or ""
        target["doctor_name"] = payload.get("doctor_name") or target.get("doctor_name") or "Bác sĩ thú y"
        if "doctor_pre_diagnosis" in payload:
            target["doctor_pre_diagnosis"] = str(payload.get("doctor_pre_diagnosis") or "").strip()
        if "severity_level" in payload:
            target["severity_level"] = payload.get("severity_level") or ""
        if "doctor_advice" in payload:
            target["doctor_advice"] = str(payload.get("doctor_advice") or "").strip()
        if "clinical_tests" in payload:
            target["clinical_tests"] = payload.get("clinical_tests") or []
        if exam:
            target["exam"] = {**(target.get("exam") or {}), **exam}
            target["doctor_prescription_notes"] = cls._prescription_text(target["exam"].get("prescriptions"))
        elif "doctor_prescription_notes" in payload:
            target["doctor_prescription_notes"] = payload.get("doctor_prescription_notes") or ""

        # Đối chiếu với AI: đồng thuận hay hiệu chỉnh
        ai_name = str(target.get("ai_disease_name") or "").strip()
        diag = str(target.get("doctor_pre_diagnosis") or "").strip()
        if payload.get("review_status") in ("agreed", "corrected"):
            target["review_status"] = payload["review_status"]
        elif ai_name and diag:
            target["review_status"] = "agreed" if diag == ai_name else "corrected"

        if finalize:
            if not diag:
                raise ValueError("Vui lòng nhập chẩn đoán của bác sĩ trước khi hoàn tất ca khám!")
            target["status"] = "completed"
            target["confirmed_at"] = target.get("confirmed_at") or now_iso
            target["completed_at"] = now_iso
        elif target.get("status") in ("pending", "no_show"):
            # Bác sĩ đã bắt đầu ghi hồ sơ -> bệnh nhân đang trong phòng khám
            target["status"] = "in_progress"
            target["called_at"] = target.get("called_at") or now_iso

        cls._save_data(data)
        cls._sync_appointment_to_supabase(target)

        ai_rec_id = target.get("ai_diagnosis_id")
        if finalize and ai_rec_id and target.get("review_status") in ("agreed", "corrected"):
            try:
                from app.database.supabase_service import SupabaseService
                rev_status = target["review_status"]
                SupabaseService.submit_doctor_review(
                    record_id=ai_rec_id,
                    doctor_id=target["doctor_id"],
                    doctor_name=target["doctor_name"],
                    review_status=rev_status,
                    corrected_disease=diag if rev_status == "corrected" else "",
                    notes=f"Chẩn đoán trực tiếp tại phòng khám (phiếu #{target.get('id')}): {diag}"
                )
            except Exception as e_rev:
                print("Lỗi đồng bộ sang diagnosis_records:", e_rev)

        return target

    @classmethod
    def submit_pre_diagnosis(cls, appointment_id: str, payload: Dict[str, Any]) -> Optional[Dict[str, Any]]:
        """Tương thích API cũ: lưu kết luận khám và chốt ca (giống save_exam với finalize)."""
        return cls.save_exam(appointment_id, {**payload, "finalize": True})

    @classmethod
    def update_status(cls, appointment_id: str, new_status: str) -> bool:
        """Cập nhật trạng thái lịch hẹn: pending | in_progress | confirmed | completed | cancelled."""
        data = cls._load_data()
        for item in data:
            if item.get("id") == appointment_id:
                item["status"] = new_status
                now_iso = datetime.now(timezone.utc).isoformat()  # lưu kèm múi giờ, đồng bộ với call_patient / save_exam
                if new_status == "cancelled" and item.get("payment_status") != "paid":
                    # Hủy lịch chưa thanh toán -> vô hiệu mã QR, không còn nhận chuyển khoản
                    item["payment_status"] = "expired"
                    item["remaining_seconds"] = 0
                    item["cancel_reason"] = "Lịch hẹn đã được hủy"
                if new_status == "in_progress":
                    item["called_at"] = now_iso
                elif new_status == "completed":
                    item["completed_at"] = now_iso
                elif new_status == "no_show":
                    item["no_show_at"] = now_iso
                elif new_status == "pending":
                    # Gọi lại bệnh nhân vắng mặt -> quay lại hàng chờ, giữ nguyên STT
                    item["no_show_at"] = None
                cls._save_data(data)
                cls._sync_appointment_to_supabase(item)
                return True
        return False

    @classmethod
    def delete_appointment(cls, appointment_id: str) -> bool:
        """Quản trị viên xóa một lịch hẹn / giao dịch VietQR khỏi hệ thống và Supabase."""
        data = cls._load_data()
        target = next((item for item in data if item.get("id") == appointment_id), None)
        if not target:
            return False
        if target.get("payment_status") == "paid":
            raise ValueError("Không thể xóa lịch đã thanh toán: đây là chứng từ thu tiền. "
                             "Chỉ xóa được lịch chưa thanh toán hoặc đã hết hạn QR.")
        new_data = [item for item in data if item.get("id") != appointment_id]
        cls._save_data(new_data)
        try:
            client = get_supabase_client()
            if client:
                client.table("appointments").delete().eq("id", appointment_id).execute()
        except Exception as e:
            print("Ghi chú xóa Supabase appointments:", e)
        return True

    @classmethod
    def get_admin_transactions(cls) -> Dict[str, Any]:
        """Lấy danh sách toàn bộ các giao dịch chuyển khoản VietQR và thống kê dòng tiền cho Quản trị viên (Admin)."""
        data = cls._load_data()
        sorted_data = sorted(data, key=lambda x: x.get("created_at", ""), reverse=True)

        total_revenue = sum(
            item.get("payment_amount", 0)
            for item in sorted_data
            if item.get("payment_status") == "paid"
        )
        paid_count = sum(1 for item in sorted_data if item.get("payment_status") == "paid")
        pending_count = sum(1 for item in sorted_data if item.get("payment_status") == "pending_payment")
        expired_count = sum(1 for item in sorted_data if item.get("payment_status") == "expired")

        transactions = []
        for item in sorted_data:
            transactions.append({
                "appointment_id": item.get("id"),
                "queue_code": item.get("queue_code", "STT-01"),
                "owner_name": item.get("owner_name"),
                "phone": item.get("phone"),
                "pet_name": item.get("pet_name"),
                "pet_species": item.get("pet_species"),
                "service_title": item.get("service_title"),
                "appointment_date": item.get("appointment_date"),
                "appointment_time": item.get("appointment_time"),
                "payment_amount": item.get("payment_amount", cls.DEFAULT_SERVICE_PRICE),
                "payment_status": item.get("payment_status", "pending_payment"),
                "payment_method": item.get("payment_method", "VietQR Online"),
                "payment_memo": item.get("payment_memo", f"PAWDERM {item.get('id')}"),
                "created_at": item.get("created_at"),
                "paid_at": item.get("paid_at"),
                "payment_qr_expires_at": item.get("payment_qr_expires_at"),
                "status": item.get("status"),
                "doctor_name": item.get("doctor_name", "BS. CKII Nguyễn Thị Mai Hương"),
                "ai_disease_name": item.get("ai_disease_name", ""),
                "ai_confidence": item.get("ai_confidence", 0),
                "doctor_pre_diagnosis": item.get("doctor_pre_diagnosis", ""),
                "bank_info": item.get("bank_info") or cls.bank_info()
            })

        return {
            "total_revenue": total_revenue,
            "paid_count": paid_count,
            "pending_count": pending_count,
            "expired_count": expired_count,
            "total_transactions": len(transactions),
            "bank_info": {
                "bank_id": VIETQR_BANK_ID,
                "account_no": VIETQR_ACCOUNT_NO,
                "account_name": VIETQR_ACCOUNT_NAME
            },
            "transactions": transactions
        }
