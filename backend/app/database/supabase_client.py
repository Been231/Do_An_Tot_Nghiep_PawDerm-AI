"""
Supabase Client — PawDerm AI
Khởi tạo kết nối Supabase một lần duy nhất (Singleton pattern).
Import `get_client()` hoặc `supabase` vào bất kỳ service nào cần truy cập database.
"""

import os
from pathlib import Path
from supabase import create_client, Client
from dotenv import load_dotenv

# Tìm file .env ở thư mục backend hoặc root
current_dir = Path(__file__).resolve().parent
backend_dir = current_dir.parent.parent
root_dir = backend_dir.parent

load_dotenv(backend_dir / ".env")
load_dotenv(root_dir / ".env")

_SUPABASE_URL: str = os.getenv("SUPABASE_URL", "")
# Ưu tiên SECRET / service_role key (chỉ đặt trên server, KHÔNG bao giờ đưa vào frontend):
# backend là nơi duy nhất truy cập DB, nên có thể bật RLS chặn toàn bộ truy cập bằng anon key.
# Chưa cấu hình thì tạm dùng anon key như trước để không làm gián đoạn hệ thống.
_SUPABASE_KEY: str = (
    os.getenv("SUPABASE_SERVICE_KEY")
    or os.getenv("SUPABASE_ANON_KEY")
    or os.getenv("SUPABASE_KEY", "")
)
if not os.getenv("SUPABASE_SERVICE_KEY"):
    import sys
    print("[WARN] Chua dat SUPABASE_SERVICE_KEY: backend dang dung anon key (khong the bat RLS).", file=sys.stderr, flush=True)

# Kiểm tra cấu hình
if not _SUPABASE_URL or _SUPABASE_URL == "https://xxxx.supabase.co":
    raise RuntimeError(
        "❌ SUPABASE_URL chưa được cấu hình!\n"
        "   → Mở file .env và điền Project URL từ Supabase Dashboard → Settings → API"
    )

if not _SUPABASE_KEY or _SUPABASE_KEY == "your-anon-public-key-here":
    raise RuntimeError(
        "❌ SUPABASE_ANON_KEY chưa được cấu hình!\n"
        "   → Mở file .env và điền anon public key từ Supabase Dashboard → Settings → API"
    )

# Tạo client (singleton toàn ứng dụng)
supabase: Client = create_client(_SUPABASE_URL, _SUPABASE_KEY)


def describe_key(key: str) -> str:
    """Cho biết LOẠI khóa (không trả về giá trị): secret | service_role | publishable | anon | invalid."""
    key = (key or "").strip()
    if not key:
        return "missing"
    if "•" in key or "*" in key:
        return "invalid (khoa bi che, chua bam hien khoa truoc khi copy)"
    if key.startswith("sb_secret_"):
        return "secret"
    if key.startswith("sb_publishable_"):
        return "publishable"
    if key.count(".") == 2:
        try:
            import base64, json
            seg = key.split(".")[1]
            payload = json.loads(base64.urlsafe_b64decode(seg + "=" * (-len(seg) % 4)))
            return str(payload.get("role", "unknown"))
        except Exception:
            return "invalid"
    return "unknown"


def active_key_type() -> str:
    """Loại khóa backend đang thực sự dùng để kết nối Supabase."""
    return describe_key(_SUPABASE_KEY)


def probe_db_access() -> str:
    """Thử đọc thật 1 dòng bảng users: 'ok' nếu thấy dữ liệu, 'empty' nếu bị RLS chặn / bảng rỗng, hoặc 'error'."""
    try:
        res = supabase.table("users").select("id").limit(1).execute()
        return "ok" if res.data else "empty (bi RLS chan hoac bang rong)"
    except Exception as e:
        return f"error: {type(e).__name__}"


def get_client() -> Client:
    """Trả về Supabase Client đã được khởi tạo."""
    return supabase


def get_supabase_client() -> Client:
    """Bí danh cho get_client() để tương thích ngược."""
    return supabase
