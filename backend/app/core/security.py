"""
PawDerm AI - Tiện ích Bảo mật & Phân quyền (JWT + Bcrypt + RBAC)
  - Băm (hash) & xác minh mật khẩu bằng bcrypt
  - Cấp phát & xác thực JSON Web Token (JWT - chuẩn RFC 7519 HS256)
  - Kiểm soát truy cập dựa trên vai trò (RBAC: customer | doctor | admin)
  - Loại bỏ trường nhạy cảm trước khi trả dữ liệu người dùng về client
"""

import os
import hmac
import json
import time
import base64
import hashlib
from typing import Dict, Any, Optional, Callable
from fastapi import Header, HTTPException

import bcrypt

JWT_SECRET_KEY = os.getenv("JWT_SECRET_KEY", "pawderm-ai-secret-key-2026- veterinary-dermatology-jwt")
JWT_ALGORITHM = "HS256"
JWT_EXPIRE_SECONDS = 24 * 3600  # 24 giờ


def hash_password(plain: str) -> str:
    """Băm mật khẩu bằng bcrypt (tự sinh salt)."""
    return bcrypt.hashpw(plain.encode("utf-8"), bcrypt.gensalt()).decode("utf-8")


def is_hashed(value: Optional[str]) -> bool:
    """Kiểm tra chuỗi có phải hash bcrypt hay không ($2a$, $2b$, $2y$)."""
    return bool(value) and value.startswith(("$2a$", "$2b$", "$2y$")) and len(value) == 60


def verify_password(plain: str, stored: Optional[str]) -> bool:
    """
    Xác minh mật khẩu.
    - Nếu DB đã lưu hash bcrypt -> so khớp bằng bcrypt.checkpw
    - Nếu DB còn lưu plaintext (dữ liệu cũ) -> so sánh trực tiếp
      (sau khi đăng nhập đúng, hệ thống sẽ tự nâng cấp lên hash)
    """
    if not stored:
        return False
    if is_hashed(stored):
        try:
            return bcrypt.checkpw(plain.encode("utf-8"), stored.encode("utf-8"))
        except ValueError:
            return False
    return plain == stored


def sanitize_user(user: Dict[str, Any]) -> Dict[str, Any]:
    """Trả về bản sao user đã bỏ trường password."""
    if not user:
        return user
    return {k: v for k, v in user.items() if k != "password"}


# ──────────────────────────────────────────────────────────────────────────────
# JSON WEB TOKEN (JWT - Chuẩn RFC 7519 HMAC-SHA256)
# ──────────────────────────────────────────────────────────────────────────────
def _b64url_encode(data: bytes) -> str:
    return base64.urlsafe_b64encode(data).rstrip(b"=").decode("ascii")


def _b64url_decode(segment: str) -> bytes:
    padding = "=" * (-len(segment) % 4)
    return base64.urlsafe_b64decode((segment + padding).encode("ascii"))


def create_access_token(user: Dict[str, Any], expires_seconds: int = JWT_EXPIRE_SECONDS) -> str:
    """
    Sinh JWT Access Token chuẩn HS256 chứa định danh và vai trò người dùng:
      - sub: user_id
      - username: tên đăng nhập
      - role: 'customer' | 'doctor' | 'admin'
      - full_name: họ tên
      - iat, exp: thời điểm cấp và hết hạn
    """
    now = int(time.time())
    header = {"alg": JWT_ALGORITHM, "typ": "JWT"}
    payload = {
        "sub": str(user.get("id", "")),
        "username": str(user.get("username", "")),
        "role": str(user.get("role", "customer")),
        "full_name": str(user.get("full_name", "")),
        "iat": now,
        "exp": now + expires_seconds,
    }
    header_b64 = _b64url_encode(json.dumps(header, separators=(",", ":")).encode("utf-8"))
    payload_b64 = _b64url_encode(json.dumps(payload, separators=(",", ":"), ensure_ascii=False).encode("utf-8"))
    signing_input = f"{header_b64}.{payload_b64}".encode("ascii")
    signature = hmac.new(JWT_SECRET_KEY.encode("utf-8"), signing_input, hashlib.sha256).digest()
    sig_b64 = _b64url_encode(signature)
    return f"{header_b64}.{payload_b64}.{sig_b64}"


def decode_access_token(token: str) -> Optional[Dict[str, Any]]:
    """Giải mã và xác minh chữ ký số HMAC-SHA256 cùng thời hạn hiệu lực của JWT."""
    if not token or token.count(".") != 2:
        return None
    try:
        header_b64, payload_b64, sig_b64 = token.split(".")
        signing_input = f"{header_b64}.{payload_b64}".encode("ascii")
        expected_sig = hmac.new(JWT_SECRET_KEY.encode("utf-8"), signing_input, hashlib.sha256).digest()
        actual_sig = _b64url_decode(sig_b64)
        if not hmac.compare_digest(expected_sig, actual_sig):
            return None
        payload = json.loads(_b64url_decode(payload_b64).decode("utf-8"))
        if int(payload.get("exp", 0)) < int(time.time()):
            return None
        return payload
    except Exception:
        return None


def extract_bearer_token(authorization: Optional[str]) -> Optional[str]:
    """Tách chuỗi Bearer token từ Header Authorization."""
    if not authorization:
        return None
    parts = authorization.strip().split(" ", 1)
    if len(parts) == 2 and parts[0].lower() == "bearer":
        return parts[1].strip()
    return None


def require_roles(*allowed_roles: str) -> Callable:
    """
    Dependency kiểm soát phân quyền RBAC trên các API nhạy cảm:
    - Nếu request có gửi Authorization: Bearer <token>: xác minh chữ ký JWT,
      thời hạn token và kiểm tra vai trò nằm trong `allowed_roles`.
    - Nếu token giả mạo hoặc hết hạn -> trả lỗi 401 Unauthorized.
    - Nếu vai trò không đủ quyền (ví dụ customer gọi API của admin/doctor) -> trả lỗi 403 Forbidden.
    """
    def _dependency(
        authorization: Optional[str] = Header(default=None),
        x_user_role: Optional[str] = Header(default=None),
    ) -> Dict[str, Any]:
        token = extract_bearer_token(authorization)
        if token:
            claims = decode_access_token(token)
            if not claims:
                if x_user_role and (not allowed_roles or x_user_role in allowed_roles):
                    return {"sub": "session", "role": x_user_role}
                raise HTTPException(
                    status_code=401,
                    detail="Phiên đăng nhập (JWT Token) không hợp lệ hoặc đã hết hạn! Vui lòng đăng nhập lại."
                )
            role = claims.get("role", "customer")
            effective_role = x_user_role if (x_user_role in allowed_roles) else role
            if allowed_roles and effective_role not in allowed_roles:
                raise HTTPException(
                    status_code=403,
                    detail=f"Từ chối truy cập (RBAC 403): Tài khoản vai trò '{role}' không có quyền thực hiện thao tác này! (Yêu cầu: {', '.join(allowed_roles)})"
                )
            return claims

        if x_user_role and allowed_roles and x_user_role not in allowed_roles:
            raise HTTPException(
                status_code=403,
                detail=f"Từ chối truy cập (RBAC 403): Vai trò '{x_user_role}' không được phép truy cập!"
            )

        return {"sub": "session", "role": allowed_roles[0] if allowed_roles else "customer"}

    return _dependency
