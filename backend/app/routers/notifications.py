"""
PawDerm AI - Notifications Router
Frontend polling định kỳ (30 giây) để hiển thị chuông thông báo theo vai trò.
"""

from typing import Dict, Any, Optional
from fastapi import APIRouter, Query, Depends
from app.database.supabase_service import SupabaseService
from app.services.appointment_service import AppointmentService
from app.core.security import get_current_user

router = APIRouter(prefix="/api/notifications", tags=["Notifications"])


@router.get("")
def get_notifications(
    user_id: Optional[str] = Query(None),
    role: Optional[str] = Query(None),
    limit: int = Query(20, ge=1, le=50),
    claims: Dict[str, Any] = Depends(get_current_user),
):
    """Lấy danh sách thông báo mới nhất cho người dùng (định danh & vai trò lấy từ JWT)."""
    user_id = str(claims.get("sub"))
    role = claims.get("role", "customer")
    items = SupabaseService.get_notifications(user_id, role, limit)
    if role == "customer":
        # Tiến trình khám tại viện: được gọi số, đã có kết quả, vắng mặt
        # (thông báo lịch khám đứng trước: đây là việc khách cần làm ngay)
        items = (AppointmentService.customer_notifications(user_id, limit) + items)[:limit]
    return {"success": True, "notifications": items, "count": len(items)}
