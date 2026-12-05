"""
PawDerm AI - Appointments & Doctor Preliminary Diagnosis & VietQR Payment Router
Quản lý lịch hẹn khám bệnh tại Bệnh viện Thú Y PawDerm:
- Khách hàng đặt lịch khám
- Tạo và kiểm tra trạng thái thanh toán VietQR tự động 10 phút
- Bác sĩ tiếp nhận, xem trạng thái thanh toán và khám sơ bộ
- Quản trị viên (Admin) theo dõi giao dịch & doanh thu viện
"""

import os
import re
from typing import Dict, Any, Optional
from fastapi import APIRouter, HTTPException, Query, Body, Depends, Header
from app.services.appointment_service import AppointmentService, VALID_STATUSES, MANUAL_PAYMENT_REASONS
from app.core.security import require_roles, get_current_user, resolve_user_id

router = APIRouter(prefix="/api/appointments", tags=["Appointments"])


@router.get("/my")
def get_my_appointments(
    user_id: Optional[str] = Query(None),
    claims: Dict[str, Any] = Depends(get_current_user),
):
    """Khách hàng lấy danh sách các lịch hẹn khám của mình."""
    user_id = resolve_user_id(claims, user_id)
    appointments = AppointmentService.get_my_appointments(user_id)
    return {"success": True, "appointments": appointments}


@router.get("/doctor", dependencies=[Depends(require_roles("doctor", "admin"))])
def get_doctor_appointments(
    date: Optional[str] = Query(None),
    time_slot: Optional[str] = Query(None),
    status: Optional[str] = Query(None)
):
    """
    Bác sĩ lấy danh sách lịch hẹn khám theo thứ tự bốc số STT (ai tới trước, ai tới sau).
    Đồng thời trả về tổng quan hàng đợi (đang gọi ai, ai tiếp theo).
    """
    appointments = AppointmentService.get_doctor_appointments(date=date, time_slot=time_slot, status=status)
    summary = AppointmentService.get_doctor_queue_summary(date=date)
    return {"success": True, "appointments": appointments, "summary": summary}


@router.get("/doctor/{appointment_id}/detail", dependencies=[Depends(require_roles("doctor", "admin"))])
def get_doctor_appointment_detail(appointment_id: str):
    """
    Hồ sơ phòng khám của một ca: phiếu hẹn, ảnh + kết quả AI, hồ sơ thú cưng,
    các lần chụp ảnh AI trước đây và tiền sử khám tại viện.
    """
    detail = AppointmentService.get_appointment_detail(appointment_id)
    if not detail:
        raise HTTPException(status_code=404, detail="Không tìm thấy lịch hẹn!")
    return {"success": True, **detail}


@router.put("/{appointment_id}/exam", dependencies=[Depends(require_roles("doctor", "admin"))])
def save_exam_record(appointment_id: str, payload: Dict[str, Any] = Body(...)):
    """
    Bác sĩ lưu hồ sơ khám: hỏi bệnh, khám lâm sàng, xét nghiệm, chẩn đoán, đơn thuốc, hẹn tái khám.
    finalize=true -> chốt chẩn đoán và hoàn tất ca khám.
    """
    try:
        updated = AppointmentService.save_exam(appointment_id, payload)
    except ValueError as ve:
        raise HTTPException(status_code=400, detail=str(ve))
    if not updated:
        raise HTTPException(status_code=404, detail="Không tìm thấy lịch hẹn!")
    finalize = bool(payload.get("finalize"))
    return {
        "success": True,
        "appointment": updated,
        "message": "Đã hoàn tất ca khám và gửi kết quả cho chủ nuôi!" if finalize else "Đã lưu nháp hồ sơ khám."
    }


@router.post("/{appointment_id}/call-patient", dependencies=[Depends(require_roles("doctor", "admin"))])
def call_patient(appointment_id: str):
    """Bác sĩ gọi bệnh nhân vào phòng khám (chuyển sang trạng thái in_progress)."""
    updated = AppointmentService.call_patient(appointment_id)
    if not updated:
        raise HTTPException(status_code=404, detail="Không tìm thấy lịch hẹn!")
    return {
        "success": True,
        "appointment": updated,
        "message": f"📢 Đã gọi bệnh nhân số {updated.get('queue_code', 'STT')} ({updated.get('pet_name')}) vào phòng khám!"
    }


@router.post("/sepay-webhook")
def sepay_payment_webhook(
    payload: Dict[str, Any] = Body(...),
    authorization: Optional[str] = Header(default=None)
):
    """
    Webhook tự động nhận thông báo biến động số dư từ SePay (MB Bank / VietQR).
    Khi khách chuyển khoản đúng mã nội dung PAWDERM <mã lịch>, hệ thống tự động
    đối soát, xác nhận thanh toán và cấp số thứ tự khám (STT) theo thời gian thực.
    """
    expected_key = os.getenv("SEPAY_API_KEY", "").strip()
    if not expected_key:
        # Không có khóa thì không thể phân biệt SePay thật với request giả mạo -> từ chối
        raise HTTPException(status_code=503, detail="Webhook SePay chưa được cấu hình SEPAY_API_KEY trên máy chủ!")
    auth_val = (authorization or "").strip()
    if auth_val not in (f"Apikey {expected_key}", f"Bearer {expected_key}", expected_key):
        raise HTTPException(status_code=401, detail="Sai khóa xác thực SePay Webhook!")

    if str(payload.get("transferType", "")).lower() != "in":
        return {"success": True, "ignored": True, "reason": "Không phải giao dịch tiền vào"}

    amount = int(payload.get("transferAmount") or 0)
    content = str(payload.get("content") or payload.get("description") or "").upper()
    gateway = str(payload.get("gateway") or "MBBank")
    allow_demo_amt = os.getenv("SEPAY_ALLOW_DEMO_AMOUNT", "false").lower() == "true"

    # Tách CHÍNH XÁC các mã lịch hẹn trong nội dung CK (ngân hàng có thể bỏ dấu '-' / khoảng trắng).
    # So khớp nguyên mã thay vì tìm chuỗi con, tránh 'APT-...-100' khớp nhầm với 'APT-...-1001'.
    content_ids = {
        f"APT{date_part}{seq_part}"
        for date_part, seq_part in re.findall(r"APT[^A-Z0-9]*(\d{8})[^A-Z0-9]*(\d+)", content)
    }

    data = AppointmentService._load_data()
    matched = None
    found_id, reason = "", "Nội dung chuyển khoản không chứa mã lịch hẹn PAWDERM hợp lệ"
    for item in reversed(data):
        apt_id = str(item.get("id") or "")
        norm_id = re.sub(r"[^A-Z0-9]", "", apt_id.upper())
        if not norm_id or norm_id not in content_ids:
            continue
        found_id = apt_id
        if item.get("payment_status") == "paid":
            reason = f"Lịch #{apt_id} đã được thanh toán trước đó (có thể khách chuyển 2 lần)"
            continue
        # Chế độ test: chỉ cần chuyển đúng số tiền ghi trên QR (PAYMENT_TEST_AMOUNT)
        expected_amt = AppointmentService.qr_amount(
            int(float(item.get("payment_amount") or AppointmentService.DEFAULT_SERVICE_PRICE))
        )
        if amount >= expected_amt or (allow_demo_amt and amount >= 2000):
            matched = item
            break
        reason = f"Chuyển thiếu tiền cho lịch #{apt_id}: nhận {amount:,}đ / cần {expected_amt:,}đ"

    if not matched:
        AppointmentService.record_unmatched_payment(payload, reason, found_id)
        return {"success": True, "matched": False, "message": f"Chưa ghép được giao dịch: {reason}. Đã chuyển cho admin xử lý."}

    try:
        # Lịch đã hết hạn QR mà tiền về muộn -> mở lại lịch nếu ca còn chỗ
        updated = AppointmentService.confirm_payment(
            matched["id"],
            method=f"VietQR Tự động (SePay {gateway})"
        )
    except ValueError as ve:
        AppointmentService.record_unmatched_payment(payload, f"Tiền về muộn cho lịch #{matched['id']}: {ve}", matched["id"])
        return {"success": True, "matched": False, "message": str(ve)}
    return {
        "success": True,
        "matched": True,
        "appointment_id": matched["id"],
        "queue_code": updated.get("queue_code") if updated else None,
        "message": f"Đã tự động đối soát thanh toán {amount:,}đ cho lịch hẹn #{matched['id']}."
    }


@router.get("/admin/transactions", dependencies=[Depends(require_roles("admin"))])
def get_admin_transactions():
    """Quản trị viên (Admin) xem danh sách giao dịch VietQR và thống kê doanh thu viện."""
    summary = AppointmentService.get_admin_transactions()
    return {"success": True, **summary}


@router.delete("/admin/transactions/{appointment_id}", dependencies=[Depends(require_roles("admin"))])
def delete_admin_transaction(appointment_id: str):
    """Quản trị viên xóa một lịch hẹn CHƯA thanh toán / hết hạn QR (lịch đã thu tiền không được xóa)."""
    try:
        deleted = AppointmentService.delete_appointment(appointment_id)
    except ValueError as ve:
        raise HTTPException(status_code=400, detail=str(ve))
    if not deleted:
        raise HTTPException(status_code=404, detail="Không tìm thấy giao dịch lịch hẹn để xóa!")
    return {"success": True, "message": f"Đã xóa giao dịch lịch hẹn #{appointment_id} thành công."}


@router.get("/admin/unmatched-payments", dependencies=[Depends(require_roles("admin"))])
def get_unmatched_payments():
    """Các khoản chuyển khoản SePay chưa ghép được vào lịch hẹn nào (sai nội dung, thiếu tiền, về muộn...)."""
    items = AppointmentService.list_unmatched_payments()
    return {"success": True, "payments": items, "open_count": sum(1 for x in items if x.get("status") == "unmatched")}


@router.post("/admin/unmatched-payments/{payment_id}/assign", dependencies=[Depends(require_roles("admin"))])
def assign_unmatched_payment(payment_id: str, payload: Dict[str, Any] = Body(...)):
    """Admin gán khoản chuyển chưa khớp vào đúng lịch hẹn (sau khi đối chiếu) -> xác nhận thanh toán lịch đó."""
    appointment_id = str(payload.get("appointment_id") or "").strip()
    if not appointment_id:
        raise HTTPException(status_code=400, detail="Vui lòng chọn lịch hẹn cần gán khoản chuyển khoản!")
    try:
        updated = AppointmentService.assign_unmatched_payment(payment_id, appointment_id)
    except ValueError as ve:
        raise HTTPException(status_code=400, detail=str(ve))
    return {"success": True, "appointment": updated,
            "message": f"Đã gán khoản chuyển khoản cho lịch #{appointment_id} ({updated.get('queue_code')})."}


@router.post("/admin/unmatched-payments/{payment_id}/ignore", dependencies=[Depends(require_roles("admin"))])
def ignore_unmatched_payment(payment_id: str):
    """Bỏ qua khoản tiền vào không liên quan đến lịch khám."""
    if not AppointmentService.ignore_unmatched_payment(payment_id):
        raise HTTPException(status_code=404, detail="Không tìm thấy khoản chuyển khoản này!")
    return {"success": True}


@router.get("/slot-availability")
def get_slot_availability(date: Optional[str] = Query(None)):
    """Kiểm tra tình trạng số người đã đặt và chỗ còn lại cho 4 khung giờ khám trong ngày."""
    from datetime import datetime, timezone, timedelta
    target_date = (date or datetime.now(timezone(timedelta(hours=7))).strftime("%Y-%m-%d")).strip()
    slots = AppointmentService.get_slot_availability(target_date)
    return {
        "success": True,
        "date": target_date,
        "slots": slots,
        "max_capacity": AppointmentService.MAX_SLOT_CAPACITY,
        "hospital_info": {
            "address": AppointmentService.HOSPITAL_ADDRESS,
            "phone": AppointmentService.HOSPITAL_PHONE,
            "hours": AppointmentService.HOSPITAL_HOURS
        }
    }


@router.post("")
def create_appointment(
    payload: Dict[str, Any] = Body(...),
    claims: Dict[str, Any] = Depends(get_current_user),
):
    """Khách hàng gửi yêu cầu đặt lịch khám tại Bệnh viện PawDerm và nhận mã thanh toán VietQR."""
    payload["user_id"] = resolve_user_id(claims, payload.get("user_id"))
    if not payload.get("pet_name"):
        raise HTTPException(status_code=400, detail="Vui lòng cung cấp tên thú cưng cần khám!")
    phone_raw = str(payload.get("phone") or "").strip().replace(" ", "").replace(".", "").replace("-", "")
    if not phone_raw:
        raise HTTPException(status_code=400, detail="Vui lòng cung cấp số điện thoại liên hệ!")
    if not re.match(r"^(0[35789][0-9]{8}|(\+84)[35789][0-9]{8})$", phone_raw):
        raise HTTPException(
            status_code=400,
            detail="Số điện thoại không hợp lệ! Vui lòng nhập đúng 10 chữ số chuẩn di động Việt Nam (đầu 03, 05, 07, 08, 09)."
        )
    payload["phone"] = phone_raw

    try:
        created = AppointmentService.create_appointment(payload)
    except ValueError as ve:
        raise HTTPException(status_code=400, detail=str(ve))
    except Exception as e:
        raise HTTPException(status_code=500, detail=f"Lỗi hệ thống khi đặt lịch: {str(e)}")

    return {
        "success": True,
        "appointment": created,
        "message": f"Đặt lịch khám cho bé {created['pet_name']} tại Bệnh viện PawDerm thành công!"
    }


@router.get("/{appointment_id}/payment-status")
def get_payment_status(appointment_id: str):
    """Khách hàng và hệ thống kiểm tra trạng thái thanh toán và số giây còn lại của mã QR."""
    status_info = AppointmentService.get_payment_status(appointment_id)
    if not status_info:
        raise HTTPException(status_code=404, detail="Không tìm thấy thông tin thanh toán cho lịch hẹn này!")
    return {"success": True, **status_info}


@router.post("/{appointment_id}/regenerate-qr")
def regenerate_payment_qr(appointment_id: str):
    """Lấy lại mã VietQR của lịch hẹn còn hạn (không gia hạn; lịch quá 10 phút đã tự hủy)."""
    try:
        updated = AppointmentService.regenerate_payment_qr(appointment_id)
    except ValueError as e:
        raise HTTPException(status_code=400, detail=str(e))
    if not updated:
        raise HTTPException(status_code=404, detail="Không tìm thấy lịch hẹn để tạo lại mã QR!")
    return {
        "success": True,
        "appointment": updated,
        "message": "Đã làm mới mã QR thanh toán!"
    }


@router.post("/{appointment_id}/simulate-payment", dependencies=[Depends(require_roles("admin"))])
def simulate_payment(appointment_id: str):
    """
    Kích hoạt thanh toán chuyển khoản thành công ngay lập tức (Dành riêng cho Thuyết minh / Demo Đồ án tốt nghiệp).
    Tự động chuyển trạng thái sang Đã thanh toán, Bác sĩ và Khách hàng sẽ thấy ngay lập tức.
    """
    updated = AppointmentService.confirm_payment(appointment_id, method="VietQR (Demo Test Thuyết Minh)")
    if not updated:
        raise HTTPException(status_code=404, detail="Không tìm thấy lịch hẹn!")
    return {
        "success": True,
        "appointment": updated,
        "message": f"⚡ Đã kích hoạt thanh toán thành công cho lịch hẹn #{appointment_id}!"
    }


@router.post("/{appointment_id}/confirm-payment", dependencies=[Depends(require_roles("admin"))])
def confirm_payment(appointment_id: str, payload: Dict[str, Any] = Body(default={})):
    """
    Admin xác nhận thanh toán THỦ CÔNG (ngoại lệ khi SePay không tự ghép được).
    Bắt buộc chọn lý do: cash | wrong_memo | not_received (+ ghi chú tùy chọn).
    """
    reason_key = str(payload.get("reason") or "").strip()
    if reason_key not in MANUAL_PAYMENT_REASONS:
        raise HTTPException(status_code=400, detail="Vui lòng chọn lý do xác nhận thanh toán thủ công!")
    note = str(payload.get("note") or "").strip()[:120]
    method = f"Xác nhận thủ công: {MANUAL_PAYMENT_REASONS[reason_key]}" + (f" – {note}" if note else "")
    try:
        updated = AppointmentService.confirm_payment(appointment_id, method=method)
    except ValueError as ve:
        raise HTTPException(status_code=400, detail=str(ve))
    if not updated:
        raise HTTPException(status_code=404, detail="Không tìm thấy lịch hẹn!")
    return {
        "success": True,
        "appointment": updated,
        "message": "Đã xác nhận thanh toán thành công!"
    }


@router.put("/{appointment_id}/pre-diagnose", dependencies=[Depends(require_roles("doctor", "admin"))])
def submit_pre_diagnosis(appointment_id: str, payload: Dict[str, Any] = Body(...)):
    """
    Bác sĩ thực hiện khám sơ bộ, đưa ra dự đoán bệnh và hướng dẫn cho khách hàng.
    """
    try:
        updated = AppointmentService.submit_pre_diagnosis(appointment_id, payload)
    except ValueError as ve:
        raise HTTPException(status_code=400, detail=str(ve))
    if not updated:
        raise HTTPException(status_code=404, detail="Không tìm thấy lịch hẹn!")
    return {
        "success": True,
        "appointment": updated,
        "message": "Đã lưu kết quả khám sơ bộ và gửi dự đoán bệnh cho khách hàng thành công!"
    }


@router.put("/{appointment_id}/status")
def update_appointment_status(
    appointment_id: str,
    payload: Dict[str, Any] = Body(...),
    caller: Dict[str, Any] = Depends(require_roles("customer", "doctor", "admin"))
):
    """Cập nhật trạng thái lịch hẹn (pending | in_progress | completed | no_show | cancelled)."""
    new_status = payload.get("status", "completed")
    if new_status not in VALID_STATUSES:
        raise HTTPException(status_code=400, detail=f"Trạng thái không hợp lệ: {new_status}")
    if caller.get("role") == "customer":
        if new_status != "cancelled":
            raise HTTPException(
                status_code=403,
                detail="Khách hàng chỉ có quyền hủy lịch hẹn ('cancelled'), không được tự ý duyệt hoàn tất ca khám!"
            )
        own = next((a for a in AppointmentService._load_data() if str(a.get("id")) == str(appointment_id)), None)
        if own and str(own.get("user_id")) != str(caller.get("sub")):
            raise HTTPException(status_code=403, detail="Bạn chỉ được hủy lịch hẹn của chính mình!")
    success = AppointmentService.update_status(appointment_id, new_status)
    if not success:
        raise HTTPException(status_code=404, detail="Không tìm thấy lịch hẹn!")
    return {
        "success": True,
        "message": f"Đã cập nhật trạng thái lịch hẹn sang: {new_status}"
    }
