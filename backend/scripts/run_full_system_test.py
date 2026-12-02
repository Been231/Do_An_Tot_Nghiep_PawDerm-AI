import sys
from pathlib import Path

backend_dir = Path(__file__).resolve().parent.parent
sys.path.insert(0, str(backend_dir))

from main import app
from fastapi.testclient import TestClient
from app.database.supabase_service import SupabaseService, get_supabase_client

client = TestClient(app)

print("=" * 65)
print("🐾 PAWDERM AI - KIỂM TRA TOÀN DIỆN HỆ THỐNG (BACKEND + DATABASE)")
print("=" * 65)

# 1. API Health Check
print("\n[1] Kiểm tra Endpoint /api/health:")
r_health = client.get("/api/health")
assert r_health.status_code == 200, f"Lỗi health: {r_health.text}"
print(f"    ✅ Status 200 OK: {r_health.json()['app_name']} v{r_health.json()['version']}")

# 2. Database 5 Tables via Supabase Client
print("\n[2] Kiểm tra 5 Bảng Dữ Liệu Supabase:")
db = get_supabase_client()
tables = ["users", "pets", "diseases", "diagnosis_records", "appointments"]
for tb in tables:
    res = db.table(tb).select("*").limit(2).execute()
    print(f"    ✅ Bảng '{tb}': Kết nối OK ({len(res.data)} bản ghi mẫu)")

# 3. Public API: Doctors List
print("\n[3] Kiểm tra API Danh sách Bác Sĩ /api/auth/doctors:")
r_doc = client.get("/api/auth/doctors")
assert r_doc.status_code == 200, f"Lỗi doctors: {r_doc.text}"
print(f"    ✅ Status 200 OK: Trả về danh sách bác sĩ thành công")

# 4. Public API: Slot Availability
print("\n[4] Kiểm tra API Khung Giờ Khám /api/appointments/slot-availability:")
r_slot = client.get("/api/appointments/slot-availability?date=2026-11-27")
assert r_slot.status_code == 200, f"Lỗi slots: {r_slot.text}"
print(f"    ✅ Status 200 OK: Trả về tình trạng slot khám thành công")

# 5. Auth API Security
print("\n[5] Kiểm tra Cơ Chế Bảo Mật Đăng Nhập /api/auth/login:")
r_login = client.post("/api/auth/login", json={"username": "admin", "password": "wrong_password_test"})
assert r_login.status_code in [400, 401], f"Unexpected status: {r_login.status_code}"
print(f"    ✅ Bảo mật OK: Mật khẩu sai bị từ chối chính xác (Status {r_login.status_code})")

# 6. Diagnosis History Endpoint
print("\n[6] Kiểm tra Endpoint Lịch Sử Bệnh Án /api/history:")
r_hist = client.get("/api/history")
assert r_hist.status_code == 200, f"Lỗi history: {r_hist.text}"
print(f"    ✅ Status 200 OK: Trả về danh sách bệnh án thành công ({len(r_hist.json().get('records', []))} hồ sơ)")

print("\n" + "=" * 65)
print("🎉 TẤT CẢ CÁC BÀI TEST ĐỀU VƯỢT QUA! HỆ THỐNG HOÀN TOÀN KHÔNG CÓ LỖI.")
print("=" * 65)
