"""
Sinh notebook Google Colab huấn luyện lại mô hình da liễu PawDerm AI.
Chạy:  python notebooks/build_colab_notebook.py
Kết quả: notebooks/PawDerm_Retrain_Colab.ipynb
"""
import json
from pathlib import Path

cells = []


def md(text):
    cells.append({"cell_type": "markdown", "metadata": {}, "source": text.strip("\n").splitlines(keepends=True)})


def code(text):
    cells.append({
        "cell_type": "code", "metadata": {}, "execution_count": None, "outputs": [],
        "source": text.strip("\n").splitlines(keepends=True),
    })


md(r"""
# 🐾 PawDerm AI — Huấn luyện lại mô hình da liễu trên Google Colab

Notebook này huấn luyện lại mô hình YOLOv8 nhận diện bệnh da (4 lớp) và xuất ra file **`best.onnx` đúng định dạng backend đang dùng**,
rồi **so sánh với mô hình cũ theo đúng cách backend chạy trên Railway** để bạn quyết định có thay hay không.

> Huấn luyện **không đụng tới Supabase hay dữ liệu của web**. Kết quả chỉ là một file mô hình mới.

### Chuẩn bị (làm 1 lần)
1. Chạy trên máy: `python notebooks/prepare_colab_upload.py` → tạo thư mục `colab_upload/` gồm:
   - `pawderm_dataset.zip` (dataset Roboflow)
   - `old_best.pt`, `old_best.onnx` (mô hình đang chạy, để so sánh)
2. Tạo thư mục **`PawDerm`** trong **Google Drive** (My Drive) và tải 3 file trên vào đó.
3. Trên Colab: **Runtime → Change runtime type → T4 GPU**.
4. **Runtime → Run all**. Khoảng 1–2 giờ với `yolov8s`, 120 epoch.

Nếu Colab ngắt giữa chừng: mở lại notebook và **Run all** — quá trình huấn luyện tự chạy tiếp từ checkpoint lưu trên Drive.
""")

md("## 1. Kiểm tra GPU")
code(r"""
!nvidia-smi -L || echo "⚠️ Chưa bật GPU: Runtime → Change runtime type → T4 GPU"
""")

md("## 2. Cài thư viện")
code(r"""
!pip -q install "ultralytics>=8.3,<9" onnx onnxruntime onnxslim
import ultralytics
ultralytics.checks()
""")

md(r"""
## 3. Cấu hình
Có thể chỉnh các giá trị dưới đây. **Không đổi `EXPECTED_NAMES`** — backend đọc lớp theo đúng thứ tự này.
""")
code(r"""
from google.colab import drive
drive.mount('/content/drive')

from pathlib import Path

DRIVE_DIR   = Path('/content/drive/MyDrive/PawDerm')     # thư mục bạn đã tải 3 file lên
DATA_ZIP    = DRIVE_DIR / 'pawderm_dataset.zip'
OLD_PT      = DRIVE_DIR / 'old_best.pt'                   # có thể thiếu: sẽ bỏ qua phần so sánh .pt
OLD_ONNX    = DRIVE_DIR / 'old_best.onnx'                 # có thể thiếu: sẽ bỏ qua phần so sánh ONNX

BASE_MODEL  = 'yolov8s.pt'   # yolov8n.pt (nhỏ, như bản cũ) | yolov8s.pt (khuyên dùng) | yolov8m.pt (lớn, chậm hơn)
EPOCHS      = 120
BATCH       = 16             # T4 16GB: yolov8s batch 16 OK; nếu báo hết bộ nhớ (CUDA OOM) giảm xuống 8
IMGSZ       = 640            # BẮT BUỘC 640: backend resize ảnh về 640x640
PATIENCE    = 30             # dừng sớm nếu 30 epoch liền không cải thiện
RUN_NAME    = 'pawderm_retrain'

RUNS_DIR    = DRIVE_DIR / 'runs'          # lưu checkpoint lên Drive để chạy tiếp được nếu Colab ngắt
EXPORT_DIR  = DRIVE_DIR / 'export'
EXPECTED_NAMES = ['Ghe_da', 'Khoe_manh', 'Nam_da', 'Ve_ran']   # 0..3 — khớp ONNX_CLASS_NAMES trong backend

for p in (RUNS_DIR, EXPORT_DIR):
    p.mkdir(parents=True, exist_ok=True)
assert DATA_ZIP.exists(), f'Không thấy {DATA_ZIP} — hãy tải pawderm_dataset.zip vào Drive/PawDerm'
print('OK. Dataset:', DATA_ZIP, f'({DATA_ZIP.stat().st_size/1e6:.1f} MB)')
print('Mô hình cũ .pt  :', OLD_PT.exists(), '| .onnx:', OLD_ONNX.exists())
""")

md("## 4. Giải nén dataset & sửa `data.yaml`\n`data.yaml` gốc chứa đường dẫn Windows (`d:/...`), cần đổi sang đường dẫn trên Colab.")
code(r"""
import zipfile, shutil, yaml

DATA_ROOT = Path('/content/data')
if DATA_ROOT.exists():
    shutil.rmtree(DATA_ROOT)
DATA_ROOT.mkdir(parents=True)
with zipfile.ZipFile(DATA_ZIP) as z:
    z.extractall(DATA_ROOT)

yaml_files = sorted(DATA_ROOT.rglob('data.yaml'))
assert yaml_files, 'Không tìm thấy data.yaml trong file zip'
DS_DIR = yaml_files[0].parent

cfg = yaml.safe_load(open(DS_DIR / 'data.yaml', encoding='utf-8'))
names = cfg['names'] if isinstance(cfg['names'], list) else [cfg['names'][i] for i in sorted(cfg['names'])]
assert names == EXPECTED_NAMES, f'Thứ tự lớp {names} KHÁC {EXPECTED_NAMES} — backend sẽ đọc sai tên bệnh!'

cfg.update({'path': str(DS_DIR), 'train': 'train/images', 'val': 'valid/images', 'test': 'test/images',
            'nc': len(names), 'names': names})
DATA_YAML = DS_DIR / 'data_colab.yaml'
yaml.safe_dump(cfg, open(DATA_YAML, 'w', encoding='utf-8'), allow_unicode=True, sort_keys=False)
print(open(DATA_YAML, encoding='utf-8').read())
""")

md("## 5. Thống kê dataset\nKiểm tra số ảnh và số nhãn từng lớp — lớp nào quá ít mẫu thì mô hình sẽ yếu ở lớp đó.")
code(r"""
from collections import Counter

IMG_EXT = {'.jpg', '.jpeg', '.png', '.bmp', '.webp'}
for split in ('train', 'valid', 'test'):
    imgs = [p for p in (DS_DIR / split / 'images').glob('*') if p.suffix.lower() in IMG_EXT]
    cnt, no_label = Counter(), 0
    for img in imgs:
        lab = DS_DIR / split / 'labels' / (img.stem + '.txt')
        lines = [l.split() for l in lab.read_text().splitlines() if l.strip()] if lab.exists() else []
        if not lines:
            no_label += 1
        for l in lines:
            cnt[names[int(l[0])]] += 1
    print(f'{split:6} {len(imgs):4} ảnh | ảnh không nhãn: {no_label:3} | ' + ', '.join(f'{n}: {cnt[n]}' for n in names))
    missing = [n for n in names if cnt[n] == 0]
    if missing:
        print(f'       ⚠️ Tập {split} KHÔNG có lớp: {missing} -> không dùng riêng tập này để đánh giá các lớp đó')
""")

md(r"""
## 6. Huấn luyện
Checkpoint được lưu vào `Drive/PawDerm/runs/` sau **mỗi epoch** (`last.pt`). Nếu Colab ngắt, chạy lại ô này sẽ **tự chạy tiếp**.
""")
code(r"""
from ultralytics import YOLO

run_dir = RUNS_DIR / RUN_NAME
last_ckpt = run_dir / 'weights' / 'last.pt'

if last_ckpt.exists():
    print('▶️ Phát hiện checkpoint, chạy tiếp từ:', last_ckpt)
    model = YOLO(str(last_ckpt))
    try:
        model.train(resume=True)
    except Exception as e:  # đã train xong toàn bộ epoch -> không resume được nữa
        print('ℹ️ Không resume (có thể đã huấn luyện xong):', e)
else:
    model = YOLO(BASE_MODEL)
    model.train(
        data=str(DATA_YAML), epochs=EPOCHS, imgsz=IMGSZ, batch=BATCH, patience=PATIENCE,
        project=str(RUNS_DIR), name=RUN_NAME, exist_ok=True, seed=42, deterministic=False,
        cos_lr=True, close_mosaic=15,
        # Tăng cường dữ liệu vừa phải cho ảnh da lông (dataset đã có lật ngang / xoay / sáng tối từ Roboflow)
        hsv_h=0.01, hsv_s=0.5, hsv_v=0.3, degrees=10, translate=0.1, scale=0.4, fliplr=0.5, mixup=0.05,
        plots=True, verbose=True,
    )

NEW_PT = run_dir / 'weights' / 'best.pt'
assert NEW_PT.exists(), f'Không thấy {NEW_PT}'
print('✅ Mô hình mới:', NEW_PT)
""")

md(r"""
## 7. Đánh giá mới vs cũ trên tập **valid** và **test**
Tập **test** của dataset hiện tại **chỉ có ảnh Khỏe mạnh**, nên muốn đo khả năng nhận diện **bệnh** phải xem kết quả trên **valid** (đủ 4 lớp).
""")
code(r"""
import pandas as pd

def eval_pt(weights, label, split):
    m = YOLO(str(weights))
    r = m.val(data=str(DATA_YAML), split=split, imgsz=IMGSZ, batch=8, plots=False, verbose=False)
    row = {'Mô hình': label, 'Tập': split, 'mAP50': r.box.map50, 'mAP50-95': r.box.map,
           'Precision': r.box.mp, 'Recall': r.box.mr}
    per_cls = {f'AP50 {names[c]}': ap for c, ap in zip(r.box.ap_class_index, r.box.ap50)}
    return {**row, **per_cls}

rows = []
for split in ('val', 'test'):
    if OLD_PT.exists():
        rows.append(eval_pt(OLD_PT, 'CŨ (đang chạy)', split))
    rows.append(eval_pt(NEW_PT, f'MỚI ({BASE_MODEL})', split))
cmp_pt = pd.DataFrame(rows).set_index(['Tập', 'Mô hình']).round(3)
display(cmp_pt)
""")

md(r"""
## 8. Xuất ONNX đúng định dạng backend
Backend (`run_onnx_yolov8`) cần: đầu vào `[1, 3, 640, 640]` cố định, đầu ra `[1, 8, 8400]` (4 toạ độ + 4 lớp), **không** gộp NMS.
""")
code(r"""
import onnxruntime as ort

onnx_path = Path(YOLO(str(NEW_PT)).export(format='onnx', imgsz=IMGSZ, opset=12, simplify=True,
                                           dynamic=False, nms=False, half=False))
sess = ort.InferenceSession(str(onnx_path), providers=['CPUExecutionProvider'])
in_shape, out_shape = sess.get_inputs()[0].shape, sess.get_outputs()[0].shape
print('Input :', in_shape, '| Output:', out_shape, f'| {onnx_path.stat().st_size/1e6:.1f} MB')
assert list(in_shape) == [1, 3, IMGSZ, IMGSZ], 'Sai kích thước đầu vào'
assert list(out_shape) == [1, 4 + len(names), 8400], 'Sai định dạng đầu ra — backend sẽ không đọc được'
NEW_ONNX = onnx_path
print('✅ ONNX hợp lệ với backend')
""")

md(r"""
## 9. Chạy thử **y hệt backend** trên ảnh valid + test: mới vs cũ
Ô này sao chép đúng cách `backend/app/services/ai_inference.py` xử lý ảnh (letterbox 640, ngưỡng 0.40, NMS 0.45) và đo:
- **Đúng bệnh**: lớp có độ tin cậy cao nhất trùng lớp chính của ảnh (lớp xuất hiện nhiều nhất trong nhãn).
- **Bỏ sót**: mô hình không phát hiện được gì ở ngưỡng 0.40 (backend khi đó dựa vào triệu chứng / hạ ngưỡng).
""")
code(r"""
import numpy as np
from PIL import Image

BACKEND_NAMES = {0: 'ghe_da', 1: 'khoe_manh', 2: 'nam_da', 3: 've_ran'}   # = ONNX_CLASS_NAMES

def backend_predict(sess, img, conf_thresh=0.40):
    # Bản sao run_onnx_yolov8 của backend (tiền xử lý + giải mã + NMS)
    orig_w, orig_h = img.size
    scale = min(640 / orig_w, 640 / orig_h)
    new_w, new_h = int(round(orig_w * scale)), int(round(orig_h * scale))
    pad_x, pad_y = (640 - new_w) // 2, (640 - new_h) // 2
    canvas = Image.new('RGB', (640, 640), (114, 114, 114))
    canvas.paste(img.resize((new_w, new_h), Image.BILINEAR), (pad_x, pad_y))
    inp = np.transpose(np.asarray(canvas, dtype=np.float32) / 255.0, (2, 0, 1))[None, ...]
    preds = sess.run(None, {sess.get_inputs()[0].name: inp})[0][0].T
    scores = preds[:, 4:]
    cls_ids = scores.argmax(1)
    confs = scores[np.arange(len(preds)), cls_ids]
    m = confs >= conf_thresh
    if not m.any():
        return []
    preds, cls_ids, confs = preds[m], cls_ids[m], confs[m]
    xc, yc, bw, bh = preds[:, 0], preds[:, 1], preds[:, 2], preds[:, 3]
    boxes = np.stack([(xc - bw/2 - pad_x)/scale, (yc - bh/2 - pad_y)/scale,
                      (xc + bw/2 - pad_x)/scale, (yc + bh/2 - pad_y)/scale], 1)
    x1, y1, x2, y2 = boxes.T
    areas = np.maximum(0, x2 - x1) * np.maximum(0, y2 - y1)
    order, keep = confs.argsort()[::-1], []
    while order.size:
        i = order[0]; keep.append(i)
        if order.size == 1: break
        xx1 = np.maximum(x1[i], x1[order[1:]]); yy1 = np.maximum(y1[i], y1[order[1:]])
        xx2 = np.minimum(x2[i], x2[order[1:]]); yy2 = np.minimum(y2[i], y2[order[1:]])
        inter = np.maximum(0, xx2 - xx1) * np.maximum(0, yy2 - yy1)
        order = order[np.where(inter / (areas[i] + areas[order[1:]] - inter + 1e-6) <= 0.45)[0] + 1]
    return [(BACKEND_NAMES[int(cls_ids[i])], float(confs[i])) for i in keep[:5]]

def backend_eval(onnx_file, label, splits=('valid', 'test')):
    sess = ort.InferenceSession(str(onnx_file), providers=['CPUExecutionProvider'])
    n = ok = miss = 0
    per_cls = {n_: [0, 0] for n_ in BACKEND_NAMES.values()}
    files = [(sp, p) for sp in splits for p in sorted((DS_DIR / sp / 'images').glob('*'))]
    for split, img_p in files:
        lab = DS_DIR / split / 'labels' / (img_p.stem + '.txt')
        ids = [int(l.split()[0]) for l in lab.read_text().splitlines() if l.strip()] if lab.exists() else []
        if not ids:
            continue
        truth = BACKEND_NAMES[Counter(ids).most_common(1)[0][0]]
        out = backend_predict(sess, Image.open(img_p).convert('RGB'))
        n += 1; per_cls[truth][1] += 1
        if not out:
            miss += 1
        elif out[0][0] == truth:
            ok += 1; per_cls[truth][0] += 1
    row = {'Mô hình': label, 'Số ảnh': n, 'Đúng bệnh (%)': 100 * ok / max(1, n), 'Bỏ sót (%)': 100 * miss / max(1, n)}
    row.update({f'Đúng {k} (%) [{v[1]} ảnh]': 100 * v[0] / max(1, v[1]) for k, v in per_cls.items()})
    return row

rows = []
if OLD_ONNX.exists():
    rows.append(backend_eval(OLD_ONNX, 'CŨ (đang chạy)'))
rows.append(backend_eval(NEW_ONNX, f'MỚI ({BASE_MODEL})'))
cmp_backend = pd.DataFrame(rows).set_index('Mô hình').round(1)
display(cmp_backend)
""")

md("## 10. Lưu kết quả lên Drive")
code(r"""
import datetime

stamp = datetime.datetime.now().strftime('%Y%m%d_%H%M')
out = EXPORT_DIR / stamp
out.mkdir(parents=True, exist_ok=True)
shutil.copy2(NEW_ONNX, out / 'best.onnx')
shutil.copy2(NEW_PT, out / 'best.pt')
for f in ('results.csv', 'results.png', 'confusion_matrix.png', 'confusion_matrix_normalized.png', 'PR_curve.png'):
    if (run_dir / f).exists():
        shutil.copy2(run_dir / f, out / f)
cmp_pt.to_csv(out / 'so_sanh_mAP.csv')
cmp_backend.to_csv(out / 'so_sanh_kieu_backend.csv')

old_ok = cmp_backend.iloc[0]['Đúng bệnh (%)'] if len(cmp_backend) > 1 else None
new_ok = cmp_backend.iloc[-1]['Đúng bệnh (%)']
print('📁 Đã lưu vào:', out)
for f in sorted(out.iterdir()):
    print('   -', f.name)
if old_ok is not None:
    verdict = 'NÊN THAY ✅' if new_ok > old_ok else 'CHƯA NÊN THAY ❌ (mô hình mới không tốt hơn)'
    print(f'\nĐúng bệnh: cũ {old_ok:.1f}% → mới {new_ok:.1f}%  =>  {verdict}')
""")

md(r"""
## 11. Thay mô hình trên web (làm trên máy của bạn)
Chỉ làm khi bảng ở mục 9 cho thấy mô hình **mới tốt hơn**.

1. Tải `best.onnx` và `best.pt` từ `Drive/PawDerm/export/<thời gian>/`.
2. **Sao lưu** mô hình cũ: đổi tên `models/best.onnx` → `models/best_old.onnx`, `models/best.pt` → `models/best_old.pt`
   (2 file này bị `.gitignore` bỏ qua nên không bị đẩy lên GitHub).
3. Chép 2 file mới vào `models/` với đúng tên `best.onnx`, `best.pt`.
4. Commit & push lên `main` → Railway tự build lại (~2 phút, web gián đoạn ngắn).
5. Thử chẩn đoán vài ảnh trên web.

**Quay lại mô hình cũ:** đổi `best_old.onnx` → `best.onnx`, commit & push.

> Dữ liệu trên Supabase (tài khoản, thú cưng, lịch hẹn, bệnh án cũ) **không bị ảnh hưởng**. Bệnh án cũ giữ nguyên kết quả cũ; chỉ các lần chẩn đoán mới dùng mô hình mới.
""")

nb = {
    "cells": cells,
    "metadata": {
        "accelerator": "GPU",
        "colab": {"provenance": [], "gpuType": "T4"},
        "kernelspec": {"display_name": "Python 3", "name": "python3"},
        "language_info": {"name": "python"},
    },
    "nbformat": 4,
    "nbformat_minor": 0,
}
target = Path(__file__).with_name("PawDerm_Retrain_Colab.ipynb")
target.write_text(json.dumps(nb, ensure_ascii=False, indent=1), encoding="utf-8")
print("Wrote", target)
