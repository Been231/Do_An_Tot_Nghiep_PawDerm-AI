"""
Chuẩn bị 3 file để tải lên Google Drive/PawDerm trước khi chạy notebook Colab.
Chạy từ thư mục gốc dự án:  python notebooks/prepare_colab_upload.py
Kết quả: colab_upload/pawderm_dataset.zip, colab_upload/old_best.pt, colab_upload/old_best.onnx
"""
import shutil
import zipfile
from pathlib import Path

ROOT = Path(__file__).resolve().parent.parent
DATASET = ROOT / "dataset" / "Pet_Skin_Disease_Detection.v1i.yolov8"
OUT = ROOT / "colab_upload"


def main():
    if not (DATASET / "data.yaml").exists():
        raise SystemExit(f"Không tìm thấy dataset tại {DATASET}")
    OUT.mkdir(exist_ok=True)

    zip_path = OUT / "pawderm_dataset.zip"
    n = 0
    with zipfile.ZipFile(zip_path, "w", zipfile.ZIP_DEFLATED) as z:
        for f in DATASET.rglob("*"):
            if f.is_file():
                z.write(f, Path(DATASET.name) / f.relative_to(DATASET))
                n += 1
    print(f"✅ {zip_path.name}: {n} file, {zip_path.stat().st_size / 1e6:.1f} MB")

    for src, dst in ((ROOT / "models" / "best.pt", "old_best.pt"), (ROOT / "models" / "best.onnx", "old_best.onnx")):
        if src.exists():
            shutil.copy2(src, OUT / dst)
            print(f"✅ {dst}: {src.stat().st_size / 1e6:.1f} MB")
        else:
            print(f"⚠️ Không có {src} — notebook sẽ bỏ qua phần so sánh với mô hình cũ")

    print(f"\n👉 Tải toàn bộ file trong {OUT} lên Google Drive → My Drive/PawDerm")


if __name__ == "__main__":
    main()
