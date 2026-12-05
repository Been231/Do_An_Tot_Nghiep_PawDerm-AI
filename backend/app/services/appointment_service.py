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
import uuid
import urllib.parse
from datetime import datetime, timedelta, timezone
from typing import Dict, Any, List, Optional
from app.database.supabase_service import get_supabase_client
from app.core.config import (
    VIETQR_BANK_ID,
    VIETQR_ACCOUNT_NO,
    VIETQR_ACCOUNT_NAME,
    PAYMENT_TIMEOUT_MINUTES,
    PAYMENT_TEST_AMOUNT
)

APPOINTMENTS_FILE = os.path.join(os.path.dirname(__file__), "..", "data", "appointments_store.json")

# Thứ tự ưu tiên sắp xếp 4 ca khám trong ngày
SLOT_ORDER = {
    "08:00 - 09:30": 1,
    "09:30 - 11:00": 2,
    "14:00 - 15:30": 3,
    "15:30 - 17:00": 4
}


class AppointmentService:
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
    SERVICE_PRICING = {
        "Khám da liễu chuyên sâu & soi tươi vi nấm": 350000,
        "Khám sơ bộ & tư vấn sau chẩn đoán AI": 200000,
        "Xử lý viêm da cấp tính & dị ứng ngoài da": 300000,
        "Tái khám & điều chỉnh phác đồ da liễu": 150000,
        # Tương thích ngược các lịch cũ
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
                    for item in data:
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
        return matched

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
            status_weight = 0 if item.get("status") == "in_progress" else (1 if item.get("status") == "pending" else 2)
            stt = item.get("queue_number") or 999
            return (d, slot_idx, status_weight, stt, item.get("created_at") or "")

        data.sort(key=sort_key)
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

        return {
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

        # Mã lịch theo ngày giờ Việt Nam; số thứ tự = lớn nhất trong ngày + 1 (không trùng kể cả khi đã xóa lịch cũ)
        date_tag = now_dt.strftime('%Y%m%d')
        prefix = f"APT-{date_tag}-"
        seqs = [
            int(str(a.get("id"))[len(prefix):])
            for a in data
            if str(a.get("id", "")).startswith(prefix) and str(a.get("id"))[len(prefix):].isdigit()
        ]
        new_id = f"{prefix}{(max(seqs) + 1 if seqs else 1):03d}"
        service_title = payload.get("service_title") or "Khám da liễu chuyên sâu & Soi tươi vi nấm"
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
            client.table("appointments").upsert(sup_payload, on_conflict="id").execute()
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

        target["payment_status"] = "paid"
        target["paid_at"] = datetime.now().isoformat()
        target["payment_method"] = method
        cls._save_data(data)
        cls._sync_appointment_to_supabase(target)
        return target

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

        target["status"] = "in_progress"
        target["called_at"] = datetime.now().isoformat()
        cls._save_data(data)
        cls._sync_appointment_to_supabase(target)
        return target

    @classmethod
    def submit_pre_diagnosis(cls, appointment_id: str, payload: Dict[str, Any]) -> Optional[Dict[str, Any]]:
        """
        Bác sĩ khám sơ bộ & hội chẩn đối chiếu kết quả chẩn đoán AI:
        - Lưu chẩn đoán lâm sàng của Bác sĩ (doctor_pre_diagnosis).
        - Lưu mức độ nghiêm trọng (severity_level).
        - Lưu các chỉ định xét nghiệm cận lâm sàng (clinical_tests).
        - Lưu lời dặn dò y tế cho chủ nuôi (doctor_advice).
        - Tự động đồng bộ cập nhật sang diagnosis_records & public.appointments trên Supabase!
        """
        data = cls._load_data()
        target = None
        for item in data:
            if item.get("id") == appointment_id:
                target = item
                break

        if not target:
            return None

        now_iso = datetime.now().isoformat()
        target["doctor_id"] = payload.get("doctor_id") or target.get("doctor_id") or "doc-001"
        target["doctor_name"] = payload.get("doctor_name") or target.get("doctor_name") or "BS. CKII Nguyễn Thị Mai Hương"
        target["doctor_pre_diagnosis"] = payload.get("doctor_pre_diagnosis") or target.get("doctor_pre_diagnosis") or "Bệnh nấm da"
        target["severity_level"] = payload.get("severity_level") or "Trung bình - Cần đến viện soi vi nấm"
        target["doctor_advice"] = payload.get("doctor_advice") or "Đeo loa chống liếm và đưa bé đến phòng khám đúng giờ hẹn."
        target["clinical_tests"] = payload.get("clinical_tests") or []
        target["doctor_prescription_notes"] = payload.get("doctor_prescription_notes") or ""
        target["review_status"] = payload.get("review_status") or "agreed"  # 'agreed' | 'corrected'
        target["status"] = payload.get("status") or "confirmed"
        target["confirmed_at"] = now_iso

        cls._save_data(data)
        cls._sync_appointment_to_supabase(target)

        # Đồng bộ sang Supabase / doctor_reviews_store nếu có liên kết AI
        ai_rec_id = target.get("ai_diagnosis_id")
        if ai_rec_id:
            try:
                from app.database.supabase_service import SupabaseService
                rev_status = payload.get("review_status") or "agreed"
                corrected_dis = target["doctor_pre_diagnosis"] if rev_status == "corrected" else ""
                SupabaseService.submit_doctor_review(
                    record_id=ai_rec_id,
                    doctor_id=target["doctor_id"],
                    doctor_name=target["doctor_name"],
                    review_status=rev_status,
                    corrected_disease=corrected_dis,
                    notes=f"Hội chẩn trực tiếp tại viện qua lịch hẹn #{target.get('id')}: {target.get('doctor_advice')}"
                )
            except Exception as e_rev:
                print("Lỗi đồng bộ sang diagnosis_records:", e_rev)

        return target

    @classmethod
    def update_status(cls, appointment_id: str, new_status: str) -> bool:
        """Cập nhật trạng thái lịch hẹn: pending | in_progress | confirmed | completed | cancelled."""
        data = cls._load_data()
        for item in data:
            if item.get("id") == appointment_id:
                item["status"] = new_status
                now_iso = datetime.now().isoformat()
                if new_status == "cancelled" and item.get("payment_status") != "paid":
                    # Hủy lịch chưa thanh toán -> vô hiệu mã QR, không còn nhận chuyển khoản
                    item["payment_status"] = "expired"
                    item["remaining_seconds"] = 0
                    item["cancel_reason"] = "Lịch hẹn đã được hủy"
                if new_status == "in_progress":
                    item["called_at"] = now_iso
                elif new_status == "completed":
                    item["completed_at"] = now_iso
                cls._save_data(data)
                cls._sync_appointment_to_supabase(item)
                return True
        return False

    @classmethod
    def delete_appointment(cls, appointment_id: str) -> bool:
        """Quản trị viên xóa một lịch hẹn / giao dịch VietQR khỏi hệ thống và Supabase."""
        data = cls._load_data()
        new_data = [item for item in data if item.get("id") != appointment_id]
        if len(new_data) == len(data):
            return False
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
                "doctor_pre_diagnosis": item.get("doctor_pre_diagnosis", "")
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
