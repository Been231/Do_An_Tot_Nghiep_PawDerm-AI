"""
PawDerm AI - Admin Management & Retrain Dataset Router
"""

from datetime import datetime
from typing import Dict, Any
from fastapi import APIRouter, HTTPException, Query, Body, Depends
from app.database.supabase_service import SupabaseService
from app.services.active_learning_service import ActiveLearningService
from app.services.email_otp import (
    send_doctor_welcome_email,
    send_doctor_notice_email,
    send_custom_email,
    is_valid_email
)
from app.core.security import require_roles

router = APIRouter(
    prefix="/api/admin",
    tags=["Admin"],
    dependencies=[Depends(require_roles("admin"))]
)


@router.get("/users")
def get_admin_users():
    """Quản lý danh sách người dùng (Khách hàng & Bác sĩ)."""
    users = SupabaseService.get_admin_users()
    return {"success": True, "users": users}


@router.post("/users")
def create_admin_user(payload: Dict[str, Any] = Body(...)):
    """
    Cấp tài khoản mới do Quản trị viên thực hiện (Đặc biệt là cấp tài khoản Bác sĩ thú y).
    Tùy chọn send_email=True: Tự động gửi thông tin tài khoản qua email cho Bác sĩ.
    """
    res = SupabaseService.create_admin_user(payload)
    if not res.get("success"):
        raise HTTPException(status_code=400, detail=res.get("error", "Không thể tạo tài khoản"))
    
    created_user = res.get("user") or {}
    email_result = None
    email_target = (payload.get("email") or created_user.get("email") or "").strip()
    
    # Nếu Admin chọn gửi thông báo qua email
    if payload.get("send_email") and email_target and is_valid_email(email_target):
        try:
            email_result = send_doctor_welcome_email(
                to_email=email_target,
                doctor_name=payload.get("full_name") or created_user.get("full_name") or payload.get("username"),
                username=payload.get("username"),
                password=payload.get("password") or "",
                specialty=payload.get("specialty") or "",
                clinic_name=payload.get("clinic_name") or ""
            )
        except Exception as e_mail:
            email_result = {"success": False, "error": str(e_mail)}

    email_note = ""
    if email_result:
        if email_result.get("success"):
            email_note = f" (đã gửi thông tin tới {email_target})"
        else:
            email_note = f" (tuy nhiên chưa gửi email được: {email_result.get('error')})"

    return {
        "success": True,
        "user": created_user,
        "email_result": email_result,
        "message": f"Đã cấp tài khoản '{payload.get('username')}' thành công{email_note}!"
    }


@router.post("/send-email-to-doctor")
def send_email_to_doctor(payload: Dict[str, Any] = Body(...)):
    """
    Quản trị viên gửi email trực tiếp tới Bác sĩ thú y:
    - Cấp lại / gửi thông tin đăng nhập
    - Thông báo duyệt tài khoản / lịch trực / ca bệnh
    - Soạn thư thông báo tùy chỉnh
    """
    to_email = (payload.get("email") or "").strip()
    if not to_email or not is_valid_email(to_email):
        raise HTTPException(status_code=400, detail="Địa chỉ email bác sĩ không hợp lệ hoặc bị để trống!")

    doctor_name = (payload.get("doctor_name") or payload.get("full_name") or "Bác sĩ").strip()
    subject = (payload.get("subject") or "Thông báo từ Ban Quản Trị PawDerm AI").strip()
    message = (payload.get("message") or "").strip()
    template_type = payload.get("template_type", "custom")

    if template_type in ("welcome", "credentials"):
        res = send_doctor_welcome_email(
            to_email=to_email,
            doctor_name=doctor_name,
            username=payload.get("username") or "",
            password=payload.get("password") or "",
            specialty=payload.get("specialty") or "",
            clinic_name=payload.get("clinic_name") or ""
        )
    else:
        if not message:
            raise HTTPException(status_code=400, detail="Vui lòng nhập nội dung thư gửi bác sĩ!")
        res = send_doctor_notice_email(
            to_email=to_email,
            doctor_name=doctor_name,
            subject=subject,
            message_content=message
        )

    if not res.get("success"):
        raise HTTPException(status_code=500, detail=res.get("error", "Lỗi gửi email tới bác sĩ"))

    return {
        "success": True,
        "message": f"Đã gửi email thành công tới Bác sĩ ({to_email})!",
        "details": res
    }


@router.put("/users/{user_id}")
def update_admin_user(user_id: str, payload: Dict[str, Any] = Body(...)):
    """Cập nhật vai trò (role), chuyên khoa, nơi công tác hoặc thông tin người dùng."""
    res = SupabaseService.update_admin_user(user_id, payload)
    if not res.get("success"):
        raise HTTPException(status_code=400, detail=res.get("error", "Không thể cập nhật thông tin tài khoản"))
    return {
        "success": True,
        "user": res.get("user"),
        "message": "Đã cập nhật thông tin và phân quyền tài khoản thành công!"
    }


@router.put("/users/{user_id}/status")
def set_user_status(user_id: str, payload: Dict[str, Any] = Body(...)):
    """Khóa/mở khóa Khách hàng hoặc Duyệt/Từ chối Bác sĩ ('active' | 'locked' | 'pending_approval')."""
    new_status = payload.get("status", "active")
    success = SupabaseService.set_user_status(user_id, new_status)
    return {"success": success, "message": f"Đã cập nhật trạng thái người dùng sang: {new_status}"}


@router.get("/diseases")
def get_disease_dictionary():
    """Lấy toàn bộ danh mục từ điển bệnh học ngoài da."""
    diseases = SupabaseService.get_disease_dictionary()
    return {"success": True, "diseases": diseases}


@router.post("/diseases")
def save_disease(payload: Dict[str, Any] = Body(...)):
    """Thêm hoặc cập nhật một bệnh trong từ điển (Tên bệnh, nguyên nhân, sơ cứu...)."""
    success = SupabaseService.save_disease_entry(payload)
    return {"success": success, "message": "Đã lưu thông tin bệnh học vào từ điển thành công!"}


@router.delete("/diseases/{disease_key}")
def delete_disease(disease_key: str):
    """Xóa một bệnh khỏi từ điển bệnh học."""
    success = SupabaseService.delete_disease_entry(disease_key)
    return {"success": success}


@router.get("/dataset")
def get_admin_dataset(only_corrected: bool = Query(False)):
    """
    Quản lý hình ảnh người dùng tải lên.
    Nếu only_corrected = True: Lọc ra các ca Bác sĩ xác nhận SAI để chuẩn bị Retrain.
    """
    dataset = SupabaseService.get_dataset_records(only_corrected=only_corrected, include_images=False)
    return {"success": True, "dataset": dataset, "count": len(dataset)}


@router.get("/dataset/export")
def export_dataset_for_retrain():
    """
    Xuất file JSON Manifest tập dữ liệu kèm nhãn Bác sĩ (Doctor Ground Truth)
    để nạp thẳng vào quy trình Huấn luyện lại (Retrain) YOLOv8 / Roboflow.
    """
    dataset = SupabaseService.get_dataset_records(only_corrected=False)
    retrain_samples = []
    for item in dataset:
        final_label = item.get("doctor_corrected_disease") if item.get("review_status") == "corrected" else item.get("disease_name_vi")
        retrain_samples.append({
            "record_id": item.get("id"),
            "image_url": item.get("image_url"),
            "ai_predicted_label": item.get("disease_name_vi"),
            "doctor_verified_label": final_label,
            "review_status": item.get("review_status"),
            "is_hard_sample": item.get("review_status") == "corrected",
            "doctor_notes": item.get("doctor_notes", ""),
            "export_format": "YOLOv8_Classification_Manifest_v1.0"
        })

    return {
        "export_date": datetime.now().isoformat(timespec="seconds"),
        "total_samples": len(retrain_samples),
        "hard_cases_count": sum(1 for s in retrain_samples if s["is_hard_sample"]),
        "dataset": retrain_samples
    }


@router.get("/dashboard")
def get_dashboard_metrics():
    """Lấy số liệu thống kê tổng thể cho Bảng điều khiển Admin."""
    metrics = SupabaseService.get_dashboard_metrics()
    return {"success": True, "metrics": metrics}


# ============================================================
# Active Learning & Auto-Retrain Pipeline Endpoints
# ============================================================

@router.get("/retrain/status")
def get_retrain_status():
    """Lấy thông tin tiến độ, số mẫu hard samples và trạng thái huấn luyện hiện tại."""
    status = ActiveLearningService.get_status()
    return {"success": True, "status": status}


@router.post("/retrain/trigger")
def trigger_retrain(payload: Dict[str, Any] = Body(default={})):
    """Kích hoạt tiến trình Active Learning Huấn luyện lại mô hình YOLOv8."""
    triggered_by = payload.get("triggered_by", "Admin Quản trị viên")
    result = ActiveLearningService.trigger_retrain(triggered_by=triggered_by)
    return result


@router.get("/retrain/history")
def get_retrain_history():
    """Lấy lịch sử các phiên bản mô hình đã Retrain (mAP50, Precision, Recall)."""
    history = ActiveLearningService.get_history()
    return {"success": True, "history": history}
