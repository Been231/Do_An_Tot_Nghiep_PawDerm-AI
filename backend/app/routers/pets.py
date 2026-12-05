"""
PawDerm AI - Pet Management Router
"""

from typing import Dict, Any, Optional
from fastapi import APIRouter, HTTPException, Query, Body, Depends
from app.database.supabase_service import SupabaseService
from app.core.security import get_current_user, resolve_user_id

router = APIRouter(prefix="/api/pets", tags=["Pets"])


@router.get("")
def get_pets(
    user_id: Optional[str] = Query(None),
    claims: Dict[str, Any] = Depends(get_current_user),
):
    """Lấy danh sách hồ sơ thú cưng của khách hàng (khách hàng chỉ xem được thú cưng của mình)."""
    user_id = resolve_user_id(claims, user_id)
    pets = SupabaseService.get_user_pets(user_id)
    return {"success": True, "pets": pets}


@router.post("")
def create_pet(
    payload: Dict[str, Any] = Body(...),
    claims: Dict[str, Any] = Depends(get_current_user),
):
    """Tạo hồ sơ thú cưng mới (tên, loài, giống, tuổi, cân nặng...)."""
    user_id = resolve_user_id(claims, payload.get("user_id"))
    pet_data = payload.get("pet", {})
    if not user_id or not pet_data.get("name"):
        raise HTTPException(status_code=400, detail="Thiếu thông tin thú cưng bắt buộc!")
    result = SupabaseService.create_pet(user_id, pet_data)
    return result


@router.put("/{pet_id}")
def update_pet(
    pet_id: str,
    payload: Dict[str, Any] = Body(...),
    claims: Dict[str, Any] = Depends(get_current_user),
):
    """Sửa hồ sơ thú cưng (khách hàng chỉ sửa được thú cưng của chính mình)."""
    if claims.get("role") != "admin":
        own_ids = {str(p.get("id")) for p in SupabaseService.get_user_pets(str(claims.get("sub")))}
        if str(pet_id) not in own_ids:
            raise HTTPException(status_code=403, detail="Bạn không có quyền sửa hồ sơ thú cưng này!")
    pet_data = payload.get("pet", {})
    if "name" in pet_data and not str(pet_data.get("name") or "").strip():
        raise HTTPException(status_code=400, detail="Tên thú cưng không được để trống!")
    result = SupabaseService.update_pet(pet_id, pet_data)
    if not result.get("success"):
        raise HTTPException(status_code=400, detail=result.get("detail", "Không cập nhật được hồ sơ thú cưng!"))
    return result


@router.delete("/{pet_id}")
def delete_pet(pet_id: str, claims: Dict[str, Any] = Depends(get_current_user)):
    """Xóa hồ sơ thú cưng (khách hàng chỉ xóa được thú cưng của chính mình)."""
    if claims.get("role") != "admin":
        own_ids = {str(p.get("id")) for p in SupabaseService.get_user_pets(str(claims.get("sub")))}
        if str(pet_id) not in own_ids:
            raise HTTPException(status_code=403, detail="Bạn không có quyền xóa hồ sơ thú cưng này!")
    success = SupabaseService.delete_pet(pet_id)
    return {"success": success}
