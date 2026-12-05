"""
PawDerm AI - Authentication & Profile Router
  - Đăng nhập (username hoặc Gmail) với mật khẩu băm bcrypt
  - Đăng ký Chủ nuôi bắt buộc xác thực Gmail thật bằng mã OTP
"""

import re
from typing import Dict, Any, Optional
from fastapi import APIRouter, HTTPException, Body, Header, Depends
from app.database.supabase_service import SupabaseService
from app.services import email_otp
from app.core.security import create_access_token, decode_access_token, extract_bearer_token, get_current_user

router = APIRouter(prefix="/api/auth", tags=["Authentication"])

USERNAME_REGEX = re.compile(r"^[A-Za-z0-9_.]{3,30}$")
PHONE_REGEX = re.compile(r"^0\d{9}$")
MIN_PASSWORD_LENGTH = 6


@router.post("/login")
def login(payload: Dict[str, Any] = Body(...)):
    """Đăng nhập tài khoản bằng Tên đăng nhập hoặc Gmail và cấp phát JWT Access Token."""
    username = (payload.get("username") or "").strip()
    password = payload.get("password") or ""
    if not username or not password:
        raise HTTPException(status_code=400, detail="Vui lòng nhập tên đăng nhập và mật khẩu!")

    user = SupabaseService.authenticate(username, password)
    if not user:
        raise HTTPException(status_code=401, detail="Tên đăng nhập hoặc mật khẩu không chính xác!")

    if user.get("status") == "locked":
        raise HTTPException(status_code=403, detail="Tài khoản này đã bị Quản trị viên tạm khóa!")

    access_token = create_access_token(user)
    return {
        "success": True,
        "access_token": access_token,
        "token_type": "bearer",
        "user": user,
        "message": f"Chào mừng {user.get('full_name', username)} quay trở lại!"
    }


@router.get("/me")
def get_current_user_profile(authorization: Optional[str] = Header(default=None)):
    """Xác minh JWT Bearer Token và trả về thông tin người dùng hiện tại."""
    token = extract_bearer_token(authorization)
    if not token:
        raise HTTPException(status_code=401, detail="Thiếu JWT Bearer Token trong Header Authorization!")
    claims = decode_access_token(token)
    if not claims:
        raise HTTPException(status_code=401, detail="JWT Token không hợp lệ hoặc đã hết hạn!")

    user = SupabaseService.get_user_by_id(claims.get("sub", "")) or {
        "id": claims.get("sub"),
        "username": claims.get("username"),
        "full_name": claims.get("full_name"),
        "role": claims.get("role", "customer"),
        "status": "active"
    }
    return {"success": True, "user": user, "claims": claims}


@router.get("/doctors")
def get_active_doctors():
    """Lấy danh sách các Bác sĩ thú y đang hoạt động trên Supabase để Khách hàng chọn khi đặt lịch."""
    all_users = SupabaseService.get_admin_users()
    doctors = [
        {
            "id": u.get("id"),
            "username": u.get("username"),
            "full_name": u.get("full_name") or u.get("username"),
            "specialty": u.get("specialty") or "Chuyên khoa Da liễu và Ký sinh trùng thú y",
            "clinic_name": u.get("clinic_name") or "Bệnh viện Thú Y PawDerm Đà Nẵng",
            "phone": u.get("phone") or ""
        }
        for u in all_users
        if u.get("role") == "doctor" and u.get("status", "active") == "active"
    ]
    return {"success": True, "doctors": doctors}


@router.post("/send-otp")
def send_otp(payload: Dict[str, Any] = Body(...)):
    """Bước 1: Gửi mã OTP 6 số tới Email (Gmail, @dau.edu.vn, v.v.) để chứng minh Email có thật."""
    email = email_otp.normalize_email(payload.get("email", ""))
    if not email_otp.is_valid_email(email):
        raise HTTPException(status_code=400, detail="Địa chỉ email không hợp lệ! (ví dụ: tenban@dau.edu.vn hoặc tenban@gmail.com)")
    if SupabaseService.email_exists(email):
        raise HTTPException(status_code=409, detail="Email này đã được dùng để đăng ký tài khoản khác!")

    result = email_otp.send_otp(email)
    if not result.get("success"):
        status = 429 if result.get("retry_after") else 400
        raise HTTPException(status_code=status, detail=result.get("error"))
    return result


@router.post("/verify-otp")
def verify_otp(payload: Dict[str, Any] = Body(...)):
    """Bước 2: Kiểm tra mã OTP người dùng nhập. Đúng -> trả verification_token."""
    result = email_otp.verify_otp(payload.get("email", ""), payload.get("code", ""))
    if not result.get("success"):
        raise HTTPException(status_code=400, detail=result.get("error"))
    return result


@router.post("/register")
def register(payload: Dict[str, Any] = Body(...)):
    """
    Bước 3: Đăng ký tài khoản Chủ nuôi.
    Bắt buộc có Gmail đã xác thực OTP (verification_token).
    Vai trò luôn là 'customer' — tài khoản Bác sĩ do Quản trị viên cấp.
    """
    username = (payload.get("username") or "").strip()
    password = payload.get("password") or ""
    full_name = (payload.get("full_name") or "").strip()
    phone = (payload.get("phone") or "").strip()
    email = email_otp.normalize_email(payload.get("email", ""))
    token = payload.get("verification_token", "")

    if not USERNAME_REGEX.match(username):
        raise HTTPException(status_code=400, detail="Tên đăng nhập 3-30 ký tự, chỉ gồm chữ, số, dấu _ hoặc dấu chấm!")
    if len(password) < MIN_PASSWORD_LENGTH:
        raise HTTPException(status_code=400, detail=f"Mật khẩu phải có ít nhất {MIN_PASSWORD_LENGTH} ký tự!")
    if not full_name:
        raise HTTPException(status_code=400, detail="Vui lòng nhập họ và tên!")
    if not PHONE_REGEX.match(phone):
        raise HTTPException(status_code=400, detail="Số điện thoại phải gồm đúng 10 chữ số và bắt đầu bằng số 0!")
    if not email_otp.is_valid_email(email):
        raise HTTPException(status_code=400, detail="Địa chỉ email không hợp lệ!")
    if not email_otp.peek_verification_token(email, token):
        raise HTTPException(status_code=400, detail="Email chưa được xác thực hoặc phiên xác thực đã hết hạn. Vui lòng xác thực lại!")

    clean_payload = {
        **payload,
        "username": username,
        "full_name": full_name,
        "phone": phone,
        "email": email,
        "role": "customer",   # Không cho client tự chọn vai trò
    }
    clean_payload.pop("verification_token", None)

    result = SupabaseService.register_user(clean_payload)
    if not result.get("success"):
        raise HTTPException(status_code=400, detail=result.get("error", "Đăng ký không thành công!"))

    # Chỉ tiêu thụ token khi đăng ký thành công (để người dùng sửa lỗi trùng username mà không phải xác thực lại)
    email_otp.consume_verification_token(email, token)
    if result.get("user"):
        result["access_token"] = create_access_token(result["user"])
        result["token_type"] = "bearer"
    return result


@router.put("/profile")
def update_profile(
    payload: Dict[str, Any] = Body(...),
    claims: Dict[str, Any] = Depends(get_current_user),
):
    """Cập nhật thông tin tài khoản (họ tên, SĐT, địa chỉ) hoặc phòng khám của Bác sĩ."""
    # Chỉ được sửa hồ sơ của chính mình (Admin được sửa hộ người khác)
    user_id = str(claims.get("sub"))
    if claims.get("role") == "admin" and payload.get("user_id"):
        user_id = str(payload.get("user_id"))
    updates = dict(payload.get("updates") or {})

    if "full_name" in updates:
        updates["full_name"] = (updates.get("full_name") or "").strip()
        if not updates["full_name"]:
            raise HTTPException(status_code=400, detail="Họ và tên không được để trống!")
    if "phone" in updates:
        updates["phone"] = (updates.get("phone") or "").strip()
        if not PHONE_REGEX.match(updates["phone"]):
            raise HTTPException(status_code=400, detail="Số điện thoại phải gồm đúng 10 chữ số và bắt đầu bằng số 0!")
    if "address" in updates:
        updates["address"] = (updates.get("address") or "").strip()

    success = SupabaseService.update_profile(user_id, updates)
    if not success:
        raise HTTPException(status_code=400, detail="Không cập nhật được hồ sơ, vui lòng thử lại!")
    user = SupabaseService.get_user_by_id(user_id)
    return {"success": True, "user": user, "message": "Đã cập nhật hồ sơ cá nhân!"}


@router.post("/change-password")
def change_password(
    payload: Dict[str, Any] = Body(...),
    claims: Dict[str, Any] = Depends(get_current_user),
):
    """Đổi mật khẩu: yêu cầu nhập đúng mật khẩu hiện tại (chỉ cho tài khoản đang đăng nhập)."""
    user_id = str(claims.get("sub"))
    old_password = payload.get("old_password") or ""
    new_password = payload.get("new_password") or ""
    if not user_id:
        raise HTTPException(status_code=400, detail="Thiếu user_id")
    if not old_password or not new_password:
        raise HTTPException(status_code=400, detail="Vui lòng nhập đầy đủ mật khẩu hiện tại và mật khẩu mới!")
    if len(new_password) < MIN_PASSWORD_LENGTH:
        raise HTTPException(status_code=400, detail=f"Mật khẩu mới phải có ít nhất {MIN_PASSWORD_LENGTH} ký tự!")
    if new_password == old_password:
        raise HTTPException(status_code=400, detail="Mật khẩu mới phải khác mật khẩu hiện tại!")

    result = SupabaseService.change_password(user_id, old_password, new_password)
    if not result.get("success"):
        raise HTTPException(status_code=400, detail=result.get("error"))
    return {"success": True, "message": "Đổi mật khẩu thành công!"}


@router.post("/forgot-password/send-otp")
def forgot_password_send_otp(payload: Dict[str, Any] = Body(...)):
    """Quên mật khẩu - Bước 1: Gửi mã OTP xác thực tới Email của tài khoản."""
    email = email_otp.normalize_email(payload.get("email", ""))
    if not email_otp.is_valid_email(email):
        raise HTTPException(status_code=400, detail="Địa chỉ email không hợp lệ! (ví dụ: tenban@dau.edu.vn hoặc tenban@gmail.com)")
    
    # Kiểm tra xem Gmail này có tài khoản trong hệ thống không
    user = SupabaseService.find_user_by_email(email)
    if not user:
        raise HTTPException(status_code=404, detail="Không tìm thấy tài khoản nào được đăng ký bằng Gmail này!")

    result = email_otp.send_otp(email)
    if not result.get("success"):
        status = 429 if result.get("retry_after") else 400
        raise HTTPException(status_code=status, detail=result.get("error"))
    return result


@router.post("/forgot-password/reset")
def forgot_password_reset(payload: Dict[str, Any] = Body(...)):
    """Quên mật khẩu - Bước 2: Xác nhận OTP và đặt mật khẩu mới."""
    email = email_otp.normalize_email(payload.get("email", ""))
    token = payload.get("verification_token", "")
    new_password = payload.get("new_password", "")

    if not email or not token or not new_password:
        raise HTTPException(status_code=400, detail="Thiếu thông tin đặt lại mật khẩu bắt buộc!")
    if len(new_password) < MIN_PASSWORD_LENGTH:
        raise HTTPException(status_code=400, detail=f"Mật khẩu mới phải có ít nhất {MIN_PASSWORD_LENGTH} ký tự!")
    
    if not email_otp.peek_verification_token(email, token):
        raise HTTPException(status_code=400, detail="Mã xác thực đã hết hạn hoặc không hợp lệ. Vui lòng nhận mã mới!")

    res = SupabaseService.reset_password_by_email(email, new_password)
    if not res.get("success"):
        raise HTTPException(status_code=400, detail=res.get("error", "Lỗi đặt lại mật khẩu!"))

    # Tiêu thụ token sau khi reset thành công
    email_otp.consume_verification_token(email, token)
    return {
        "success": True, 
        "username": res.get("username", ""),
        "message": "Đặt lại mật khẩu thành công! Vui lòng đăng nhập bằng mật khẩu mới."
    }
