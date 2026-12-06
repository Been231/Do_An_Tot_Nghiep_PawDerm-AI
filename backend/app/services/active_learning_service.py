"""
PawDerm AI - Active Learning & Model Registry Service

Quản lý chu trình Active Learning dựa trên dữ liệu THẬT:
1. Đếm "Hard Samples": các ca AI chẩn đoán sai đã được Bác sĩ đính chính (review_status = 'corrected').
2. Đọc sổ đăng ký mô hình (models/model_registry.json): mỗi lần huấn luyện thật trên Google Colab
   hoặc máy local được ghi lại kèm chỉ số đo bằng ultralytics val() (mAP50, mAP50-95, Precision, Recall).

Việc huấn luyện KHÔNG chạy trên server (Railway chỉ có CPU, không có GPU/PyTorch).
Quy trình: xuất dữ liệu -> huấn luyện trên Colab (colab/train_pawderm_colab.ipynb)
-> chạy scripts/register_model.py để chép trọng số mới và ghi sổ đăng ký -> push để deploy.
"""

import os
import json
from typing import Dict, Any, List, Optional
from app.database.supabase_service import SupabaseService

REGISTRY_FILE = os.path.abspath(
    os.path.join(os.path.dirname(__file__), "..", "..", "..", "models", "model_registry.json")
)


class ActiveLearningService:
    # Số ca Bác sĩ đính chính tối thiểu để đề xuất huấn luyện lại
    RETRAIN_THRESHOLD = 5

    @classmethod
    def _load_registry(cls) -> List[Dict[str, Any]]:
        """Đọc sổ đăng ký mô hình, mới nhất trước. Trả về [] nếu chưa có."""
        try:
            with open(REGISTRY_FILE, "r", encoding="utf-8") as f:
                data = json.load(f)
            return data if isinstance(data, list) else []
        except FileNotFoundError:
            return []
        except Exception as e:
            print(f"⚠️ Không đọc được model_registry.json: {e}")
            return []

    @classmethod
    def _deployed_model(cls, registry: List[Dict[str, Any]]) -> Optional[Dict[str, Any]]:
        for entry in registry:
            if entry.get("deployed"):
                return entry
        return registry[0] if registry else None

    @classmethod
    def get_status(cls) -> Dict[str, Any]:
        """Trạng thái mô hình đang chạy (số liệu thật) và số mẫu khó chờ học."""
        hard_count: Optional[int] = None
        total_cases: Optional[int] = None
        try:
            records = SupabaseService.get_dataset_records(only_corrected=False)
            total_cases = len(records)
            hard_count = sum(1 for r in records if r.get("review_status") == "corrected")
        except Exception as e:
            print(f"⚠️ Không đếm được hard samples: {e}")

        registry = cls._load_registry()
        current = cls._deployed_model(registry)
        baseline = registry[-1] if registry else None

        hard_since_current = None
        if hard_count is not None and current is not None:
            hard_since_current = max(hard_count - int(current.get("hard_samples", 0) or 0), 0)

        return {
            "has_model_info": current is not None,
            "current_model": current,
            "baseline_version": baseline.get("version") if baseline else None,
            "baseline_mAP50": (baseline or {}).get("metrics", {}).get("mAP50"),
            "hard_samples_count": hard_count,
            "new_hard_samples": hard_since_current,
            "total_samples_count": total_cases,
            "threshold": cls.RETRAIN_THRESHOLD,
            "ready_to_retrain": (hard_since_current or 0) >= cls.RETRAIN_THRESHOLD,
            "models_count": len(registry),
        }

    @classmethod
    def get_history(cls) -> List[Dict[str, Any]]:
        return cls._load_registry()
