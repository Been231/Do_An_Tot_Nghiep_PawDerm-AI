"""
PawDerm AI - Phục vụ ảnh tổn thương qua đường dẫn thay vì nhúng base64 trong JSON.

Ảnh chẩn đoán AI được lưu trong DB dưới dạng data URL base64 (~200 KB/ảnh). Nhúng thẳng vào các
API danh sách làm phản hồi nặng hàng MB (vd: lịch sử 47 lần quét ~7,6 MB) và trình duyệt không lưu
đệm được. Middleware trong main.py gọi externalize_images() để thay mỗi data URL bằng đường dẫn:

  - /api/media/diagnosis/<id>  : ảnh của một hồ sơ quét AI (đọc lại từ DB được -> bền qua các lần deploy)
  - /api/media/cache/<hash>.<ext>: ảnh không gắn được với hồ sơ nào (đệm trên máy chủ)

Trình duyệt chỉ tải ảnh đang hiển thị và lưu đệm lâu dài (ảnh của một hồ sơ không bao giờ đổi).
"""
import base64
import hashlib
import os
import re
from typing import Any, Optional, Tuple

MEDIA_DIR = os.path.join(os.path.dirname(__file__), "..", "data", "media_cache")
_DATA_URL_RE = re.compile(r"^data:(image/[a-zA-Z0-9.+-]+);base64,(.+)$", re.S)
_UUID_RE = re.compile(r"^[0-9a-fA-F]{8}-[0-9a-fA-F]{4}-[0-9a-fA-F]{4}-[0-9a-fA-F]{4}-[0-9a-fA-F]{12}$")
_EXT = {"image/jpeg": "jpg", "image/jpg": "jpg", "image/png": "png", "image/webp": "webp", "image/gif": "gif"}
MIME_BY_EXT = {"jpg": "image/jpeg", "png": "image/png", "webp": "image/webp", "gif": "image/gif"}


def media_path(record_id: Any) -> str:
    """Đường dẫn tương đối tới ảnh của một hồ sơ quét AI (middleware đổi thành đường dẫn đầy đủ)."""
    return f"/api/media/diagnosis/{record_id}"


def is_diagnosis_id(value: Any) -> bool:
    return bool(_UUID_RE.match(str(value or "")))


def is_inline_or_media(value: Any) -> bool:
    """Ảnh dạng base64 hoặc đường dẫn /api/media (không cần lưu kèm lịch hẹn khi đã có mã hồ sơ AI)."""
    v = str(value or "")
    return v.startswith("data:image/") or "/api/media/" in v


def parse_data_url(value: str) -> Optional[Tuple[str, bytes]]:
    """data:image/jpeg;base64,... -> (mime, bytes). None nếu không phải ảnh base64 hợp lệ."""
    m = _DATA_URL_RE.match(value or "")
    if not m:
        return None
    try:
        return m.group(1).lower(), base64.b64decode(m.group(2))
    except Exception:
        return None


def _ensure_dir() -> None:
    os.makedirs(MEDIA_DIR, exist_ok=True)


def cache_path(name: str) -> str:
    return os.path.join(MEDIA_DIR, name)


def write_cache(name: str, data: bytes) -> None:
    try:
        _ensure_dir()
        path = cache_path(name)
        if not os.path.exists(path):
            with open(path, "wb") as f:
                f.write(data)
    except Exception as e:
        print("Ghi chú lưu đệm ảnh:", e)


def _cache_data_url(value: str) -> Optional[str]:
    """Lưu đệm một data URL theo mã băm nội dung, trả về tên tệp."""
    parsed = parse_data_url(value)
    if not parsed:
        return None
    mime, data = parsed
    name = f"{hashlib.sha256(data).hexdigest()[:32]}.{_EXT.get(mime, 'jpg')}"
    write_cache(name, data)
    return name


def _media_url(base: str, value: str, record_id: Any) -> str:
    rid = str(record_id or "")
    if _UUID_RE.match(rid):
        # Đệm luôn bản đang có trong tay để lần tải ảnh đầu tiên không phải đọc lại DB
        parsed = parse_data_url(value)
        if parsed:
            write_cache(f"diag-{rid}", parsed[1])
            write_cache(f"diag-{rid}.mime", parsed[0].encode())
        return f"{base}/api/media/diagnosis/{rid}"
    name = _cache_data_url(value)
    return f"{base}/api/media/cache/{name}" if name else value


def externalize_images(obj: Any, base: str) -> Any:
    """Duyệt JSON, thay data URL ảnh ở image_url / ai_image_url bằng đường dẫn /api/media/..."""
    if isinstance(obj, list):
        return [externalize_images(x, base) for x in obj]
    if not isinstance(obj, dict):
        return obj
    out = {}
    for k, v in obj.items():
        if isinstance(v, str) and k in ("image_url", "ai_image_url") and v.startswith("/api/media/"):
            out[k] = f"{base}{v}"  # đường dẫn tương đối do backend tạo sẵn -> đường dẫn đầy đủ
        elif isinstance(v, str) and v.startswith("data:image/") and k in ("image_url", "ai_image_url"):
            record_id = obj.get("id") if k == "image_url" else obj.get("ai_diagnosis_id")
            out[k] = _media_url(base, v, record_id)
        else:
            out[k] = externalize_images(v, base)
    return out
