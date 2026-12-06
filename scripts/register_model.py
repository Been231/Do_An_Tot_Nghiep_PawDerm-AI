"""
Đưa mô hình huấn luyện trên Google Colab vào dự án PawDerm AI.

Cách dùng (chạy ở thư mục gốc dự án):
    python scripts/register_model.py "C:/Users/<ban>/Downloads/export"
    python scripts/register_model.py <thư mục export> --notes "Thêm 12 ca khó tháng 12"

Thư mục export (tải từ Drive: MyDrive/PawDerm/export) phải có:
    best.pt, best.onnx, registry_entry.json

Script sẽ:
    1. Kiểm tra best.onnx có đúng định dạng backend cần: vào (1,3,640,640), ra (1,8,8400).
    2. Sao lưu models/best.pt và models/best.onnx hiện tại vào models/backup/<phiên bản cũ>/.
    3. Chép trọng số mới vào models/.
    4. Thêm phiên bản mới vào models/model_registry.json (trang Admin đọc file này).
"""

import argparse
import json
import os
import shutil
import sys

if hasattr(sys.stdout, "reconfigure"):
    sys.stdout.reconfigure(encoding="utf-8")

ROOT = os.path.dirname(os.path.dirname(os.path.abspath(__file__)))
MODELS = os.path.join(ROOT, "models")
REGISTRY = os.path.join(MODELS, "model_registry.json")
CLASS_NAMES = ["Ghe_da", "Khoe_manh", "Nam_da", "Ve_ran"]


def fail(msg: str):
    print(f"❌ {msg}")
    sys.exit(1)


def check_onnx(path: str):
    try:
        import numpy as np
        import onnxruntime as ort
    except ImportError:
        print("⚠️ Chưa cài onnxruntime nên bỏ qua bước kiểm tra ONNX (pip install onnxruntime).")
        return
    sess = ort.InferenceSession(path, providers=["CPUExecutionProvider"])
    inp = sess.get_inputs()[0]
    out = sess.run(None, {inp.name: np.zeros((1, 3, 640, 640), np.float32)})[0]
    if tuple(out.shape) != (1, 8, 8400):
        fail(f"best.onnx trả ra {out.shape}, backend cần (1, 8, 8400). Hãy xuất lại với imgsz=640, nms=False.")
    print("✅ best.onnx đúng định dạng (1, 8, 8400)")


def main():
    ap = argparse.ArgumentParser(description="Đưa mô hình mới từ Colab vào models/")
    ap.add_argument("export_dir", help="Thư mục chứa best.pt, best.onnx, registry_entry.json")
    ap.add_argument("--version", help="Tên phiên bản (mặc định tự tăng: v2.0, v3.0, ...)")
    ap.add_argument("--notes", help="Ghi chú hiển thị ở trang Admin")
    args = ap.parse_args()

    src = os.path.abspath(args.export_dir)
    files = {n: os.path.join(src, n) for n in ("best.pt", "best.onnx", "registry_entry.json")}
    for name, path in files.items():
        if not os.path.exists(path):
            fail(f"Thiếu {name} trong {src}")

    with open(files["registry_entry.json"], encoding="utf-8") as f:
        entry = json.load(f)
    names = entry.get("class_names")
    if names and names != CLASS_NAMES:
        fail(f"Thứ tự lớp {names} khác với backend {CLASS_NAMES}. Không dùng được mô hình này.")

    check_onnx(files["best.onnx"])

    registry = []
    if os.path.exists(REGISTRY):
        with open(REGISTRY, encoding="utf-8") as f:
            registry = json.load(f)

    version = args.version or f"v{len(registry) + 1}.0"
    if any(r.get("version") == version for r in registry):
        fail(f"Phiên bản {version} đã tồn tại trong model_registry.json, hãy dùng --version khác.")

    # Sao lưu mô hình đang chạy
    current = next((r for r in registry if r.get("deployed")), None)
    backup_dir = os.path.join(MODELS, "backup", current["version"] if current else "previous")
    os.makedirs(backup_dir, exist_ok=True)
    for name in ("best.pt", "best.onnx"):
        old = os.path.join(MODELS, name)
        if os.path.exists(old):
            shutil.copy2(old, os.path.join(backup_dir, name))
    print(f"📦 Đã sao lưu mô hình cũ vào {backup_dir}")

    for name in ("best.pt", "best.onnx"):
        shutil.copy2(files[name], os.path.join(MODELS, name))
    print("📥 Đã chép best.pt và best.onnx mới vào models/")

    entry.pop("class_names", None)
    entry["version"] = version
    entry["deployed"] = True
    if args.notes:
        entry["notes"] = args.notes
    for r in registry:
        r["deployed"] = False
    registry.insert(0, entry)
    with open(REGISTRY, "w", encoding="utf-8") as f:
        json.dump(registry, f, ensure_ascii=False, indent=2)
        f.write("\n")

    m = entry.get("metrics", {})
    print(f"📝 Đã ghi {version} vào models/model_registry.json")
    print(f"   mAP50 = {m.get('mAP50')}%, mAP50-95 = {m.get('mAP50_95')}%, "
          f"Precision = {m.get('precision')}%, Recall = {m.get('recall')}%")
    if current:
        print(f"   (bản cũ {current['version']}: mAP50 = {current.get('metrics', {}).get('mAP50')}%)")
    print("\nBước tiếp theo: chạy thử backend ở máy, rồi:")
    print("   git add models/best.pt models/best.onnx models/model_registry.json")
    print(f'   git commit -m "feat(model): deploy {version}"  &&  git push')
    print(f"Muốn quay lại bản cũ: chép file trong {backup_dir} vào models/ và sửa 'deployed' trong model_registry.json.")


if __name__ == "__main__":
    main()
