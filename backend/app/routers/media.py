"""
PawDerm AI - Phục vụ ảnh tổn thương (thay cho base64 nhúng trong JSON).
Đường dẫn do app.core.media.externalize_images() sinh ra; trình duyệt lưu đệm lâu dài.
"""
import os
import re

from fastapi import APIRouter, HTTPException
from fastapi.responses import FileResponse, RedirectResponse, Response

from app.core.media import MIME_BY_EXT, cache_path, parse_data_url, write_cache
from app.database.supabase_client import get_supabase_client

router = APIRouter(prefix="/api/media", tags=["Media"])

# Ảnh của một hồ sơ / một nội dung không bao giờ thay đổi -> cho phép lưu đệm 1 năm
CACHE_HEADERS = {"Cache-Control": "public, max-age=31536000, immutable"}
_UUID_RE = re.compile(r"^[0-9a-fA-F]{8}-[0-9a-fA-F]{4}-[0-9a-fA-F]{4}-[0-9a-fA-F]{4}-[0-9a-fA-F]{12}$")
_CACHE_NAME_RE = re.compile(r"^[0-9a-f]{32}\.(jpg|png|webp|gif)$")


@router.get("/diagnosis/{record_id}")
def diagnosis_image(record_id: str):
    """Ảnh tổn thương của một hồ sơ quét AI (đệm trên máy chủ, đọc DB khi chưa có)."""
    if not _UUID_RE.match(record_id):
        raise HTTPException(status_code=404, detail="Không tìm thấy ảnh")
    name = f"diag-{record_id}"
    path, mime_path = cache_path(name), cache_path(f"{name}.mime")
    if not os.path.exists(path):
        client = get_supabase_client()
        rows = []
        if client:
            try:
                rows = client.table("diagnosis_records").select("image_url").eq("id", record_id).limit(1).execute().data or []
            except Exception as e:
                print("Ghi chú đọc ảnh chẩn đoán:", e)
        image_url = (rows[0].get("image_url") if rows else "") or ""
        if image_url.startswith("http"):
            return RedirectResponse(image_url, headers=CACHE_HEADERS)
        parsed = parse_data_url(image_url)
        if not parsed:
            raise HTTPException(status_code=404, detail="Không tìm thấy ảnh")
        write_cache(name, parsed[1])
        write_cache(f"{name}.mime", parsed[0].encode())
        return Response(parsed[1], media_type=parsed[0], headers=CACHE_HEADERS)
    mime = "image/jpeg"
    try:
        with open(mime_path, "r", encoding="utf-8") as f:
            mime = f.read().strip() or mime
    except Exception:
        pass
    return FileResponse(path, media_type=mime, headers=CACHE_HEADERS)


@router.get("/cache/{name}")
def cached_image(name: str):
    """Ảnh không gắn được với hồ sơ nào, đệm theo mã băm nội dung."""
    if not _CACHE_NAME_RE.match(name) or not os.path.exists(cache_path(name)):
        raise HTTPException(status_code=404, detail="Ảnh đã hết hạn lưu đệm, vui lòng tải lại trang")
    return FileResponse(cache_path(name), media_type=MIME_BY_EXT[name.rsplit(".", 1)[1]], headers=CACHE_HEADERS)
