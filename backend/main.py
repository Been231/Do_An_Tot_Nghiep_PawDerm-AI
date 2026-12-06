"""
PawDerm AI - REST API Server (FastAPI Clean Architecture)
Điều phối các Router theo phân hệ:
  1. Auth & Profile Router: /api/auth
  2. Pets Router: /api/pets
  3. Diagnosis & History Router: /api/diagnose, /api/history
  4. Doctor Router: /api/doctor
  5. Admin Router: /api/admin
"""

import json
import os
import sys
from pathlib import Path
from fastapi import FastAPI, Request
from fastapi.middleware.cors import CORSMiddleware
from fastapi.middleware.gzip import GZipMiddleware
from fastapi.responses import Response

# Đảm bảo thư mục backend luôn nằm trong sys.path
backend_dir = Path(__file__).resolve().parent
if str(backend_dir) not in sys.path:
    sys.path.insert(0, str(backend_dir))

from app.core import config
from app.database.supabase_client import active_key_type, probe_db_access
from app.routers import (
    auth as auth_module,
    pets as pets_module,
    diagnosis as diagnosis_module,
    doctor as doctor_module,
    admin as admin_module,
    notifications as notifications_module,
    appointments as appointments_module,
    media as media_module
)
from app.core.media import externalize_images

app = FastAPI(
    title=f"{config.APP_NAME} API Gateway",
    description="Hệ thống REST API phục vụ Phân tích Da liễu Thú Cưng & Active Learning Đồ Án Tốt Nghiệp",
    version="2.0.0"
)

# Cấu hình CORS: chỉ cho phép các domain Frontend tin cậy
# Thêm domain deploy thực tế qua biến môi trường ALLOWED_ORIGINS (phân cách bằng dấu phẩy)
DEFAULT_ORIGINS = [
    "http://localhost:5173",
    "http://127.0.0.1:5173",
    "http://localhost:4173",
    "http://127.0.0.1:4173",
    "https://do-an-tot-nghiep-paw-derm-ai.vercel.app",
]
extra_origins = [o.strip() for o in os.getenv("ALLOWED_ORIGINS", "").split(",") if o.strip()]

app.add_middleware(
    CORSMiddleware,
    allow_origins=DEFAULT_ORIGINS + extra_origins,
    # Chỉ các bản preview của chính project này trên Vercel (không mở cho mọi *.vercel.app)
    allow_origin_regex=r"https://do-an-tot-nghiep-paw-derm-ai(-[a-z0-9-]+)?\.vercel\.app",
    allow_credentials=True,
    allow_methods=["GET", "POST", "PUT", "PATCH", "DELETE", "OPTIONS"],
    allow_headers=["*"],
)

# -----------------------------------------------------------------------------
# GẮN CÁC ROUTER CHỨC NĂNG THEO TỪNG PHÂN HỆ
# -----------------------------------------------------------------------------
app.include_router(auth_module.router)
app.include_router(pets_module.router)
app.include_router(diagnosis_module.router)
app.include_router(doctor_module.router)
app.include_router(admin_module.router)
app.include_router(notifications_module.router)
app.include_router(appointments_module.router)
app.include_router(media_module.router)


# Ảnh tổn thương trong JSON: đổi base64 (~200 KB/ảnh) và đường dẫn tương đối /api/media/... do backend
# tạo sẵn thành đường dẫn đầy đủ tới máy chủ này, để trình duyệt chỉ tải ảnh đang hiển thị và lưu đệm.
# Bỏ qua API xuất dữ liệu huấn luyện (cần giữ nguyên ảnh để huấn luyện ngoại tuyến).
_KEEP_INLINE_IMAGES = ("/api/media", "/api/admin/dataset/export")


@app.middleware("http")
async def externalize_inline_images(request: Request, call_next):
    response = await call_next(request)
    path = request.url.path
    if (not path.startswith("/api/") or path.startswith(_KEEP_INLINE_IMAGES)
            or "application/json" not in response.headers.get("content-type", "")):
        return response
    body = b"".join([chunk async for chunk in response.body_iterator])
    headers = {k: v for k, v in response.headers.items() if k.lower() != "content-length"}
    if b"data:image/" in body or b'"/api/media/' in body:
        try:
            proto = request.headers.get("x-forwarded-proto") or request.url.scheme
            host = request.headers.get("x-forwarded-host") or request.headers.get("host") or request.url.netloc
            data = externalize_images(json.loads(body), f"{proto}://{host}")
            body = json.dumps(data, ensure_ascii=False).encode("utf-8")
        except Exception as e:
            print("Ghi chú rút gọn ảnh trong phản hồi:", e)
    return Response(content=body, status_code=response.status_code, headers=headers)


# Nén gzip các phản hồi lớn. Thêm SAU middleware trên để nằm ngoài cùng: nén kết quả đã rút gọn ảnh
# (nếu nén trước, middleware trên chỉ thấy dữ liệu đã nén và không thay được ảnh base64).
app.add_middleware(GZipMiddleware, minimum_size=1024)


@app.get("/api/health", tags=["Health"])
def health_check():
    """Kiểm tra tình trạng sẵn sàng của hệ thống."""
    from app.services.active_learning_service import ActiveLearningService
    registry = ActiveLearningService.get_history()
    deployed = next((m for m in registry if m.get("deployed")), None)
    return {
        "status": "healthy",
        "app_name": config.APP_NAME,
        "version": "2.0.2-onnx-coco",
        "roles_supported": ["customer", "doctor", "admin"],
        "ai_engine": "AIInferenceService (YOLOv8/Roboflow Simulation & Hook)",
        # Phiên bản mô hình đang chạy (models/model_registry.json) để kiểm tra deploy đã cập nhật chưa
        "model_version": deployed.get("version") if deployed else None,
        "model_base": deployed.get("base_model") if deployed else None,
        # Chỉ cho biết biến bảo mật ĐÃ được đặt hay chưa (không bao giờ trả về giá trị)
        "security_config": {
            "jwt_secret_configured": bool(os.getenv("JWT_SECRET_KEY", "").strip()),
            "supabase_service_key_configured": bool(os.getenv("SUPABASE_SERVICE_KEY", "").strip()),
            # Phải là "secret" hoặc "service_role" thì mới được bật RLS
            "supabase_active_key_type": active_key_type(),
            # Đọc thử thật từ DB: phải là "ok" (nếu "empty" khi đã bật RLS => backend đang không dùng secret key)
            "supabase_db_read": probe_db_access(),
            "sepay_api_key_configured": bool(os.getenv("SEPAY_API_KEY", "").strip()),
            "sepay_demo_amount_enabled": os.getenv("SEPAY_ALLOW_DEMO_AMOUNT", "false").lower() == "true",
            "payment_test_amount": config.PAYMENT_TEST_AMOUNT,
        },
    }


if __name__ == "__main__":
    import uvicorn
    uvicorn.run("main:app", host="127.0.0.1", port=8000, reload=True)
