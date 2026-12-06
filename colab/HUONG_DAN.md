# Huấn luyện mô hình PawDerm AI trên Google Colab

Quy trình gồm 3 phần: **đưa dữ liệu lên Drive → cho AI học trên Colab → mang mô hình về dự án**.
Toàn bộ chạy trên GPU miễn phí của Google; máy bạn chỉ cần trình duyệt trong lúc train.

---

## Phần 1. Đưa dữ liệu lên Google Drive

1. Mở https://drive.google.com (đăng nhập tài khoản Google bạn sẽ dùng cho Colab).
2. Bấm **+ Mới → Thư mục mới**, đặt tên đúng là `PawDerm`.
3. Mở thư mục `PawDerm`, bấm **+ Mới → Tải tệp lên**, chọn file
   `colab/pawderm_dataset.zip` trong thư mục dự án (khoảng 28 MB).
4. Chờ tải xong. Đường dẫn trên Drive phải là: `MyDrive/PawDerm/pawderm_dataset.zip`.

> Nếu bạn sửa hoặc thêm ảnh vào `dataset/Pet_Skin_Disease_Detection.v1i.yolov8/`, hãy nén lại thành zip
> (chọn **các thư mục `train`, `valid`, `test` và file `data.yaml`** rồi nén, không nén thư mục cha)
> và tải lên đè file cũ.

## Phần 2. Cho AI học trên Colab

1. Mở https://colab.research.google.com → **Tải lên** (hoặc **Tệp → Tải sổ tay lên**)
   → chọn `colab/train_pawderm_colab.ipynb`.
2. Menu **Thời gian chạy (Runtime) → Thay đổi loại thời gian chạy → T4 GPU → Lưu**.
3. Chạy từng ô từ trên xuống (bấm nút ▶ ở mỗi ô, hoặc Shift + Enter):

| Ô | Việc làm | Lưu ý |
|---|---|---|
| 1 | Kiểm tra GPU | Phải thấy chữ `Tesla T4`. Nếu báo lỗi là chưa bật GPU |
| 2 | Cài thư viện | Khoảng 1 phút |
| 3 | Kết nối Drive | Hiện cửa sổ xin quyền → chọn tài khoản → **Cho phép** |
| 4 | Giải nén dataset | In ra số ảnh train/valid/test |
| 5 | **Huấn luyện** | Khoảng 30–60 phút với yolov8s. **Giữ tab mở** |
| 6 | Đánh giá | So sánh với model cũ (valid mAP50 = 93.2%) |
| 7 | Biểu đồ | Xem đường loss/mAP, ma trận nhầm lẫn |
| 8 | Xuất ONNX | Sửa `HARD_SAMPLES` nếu lần này có gộp ca Bác sĩ đính chính |

**Nếu Colab bị ngắt giữa chừng** (hết giờ, mất mạng, đóng tab): mở lại notebook, chạy ô 1–4,
rồi chạy ô **5b** (thay cho ô 5). Mô hình học tiếp từ epoch đang dở vì checkpoint được lưu trên Drive.

**Nếu báo `CUDA out of memory`**: ở ô 5 đổi `BATCH = 32` thành `BATCH = 16`, chạy lại.

Sau ô 8, trên Drive có thư mục `MyDrive/PawDerm/export/` gồm 3 file:
`best.pt`, `best.onnx`, `registry_entry.json`.

**Chỉ dùng mô hình mới nếu ở ô 6 điểm valid mAP50 / mAP50-95 cao hơn model đang chạy.**

## Phần 3. Mang mô hình về dự án

1. Trên Drive, mở `PawDerm/export`, chọn cả 3 file → chuột phải → **Tải xuống**.
   Drive gộp thành 1 file zip → giải nén, ví dụ ra `C:\Users\<bạn>\Downloads\export`.
2. Mở terminal ở thư mục dự án, chạy:
   ```
   python scripts/register_model.py "C:/Users/<bạn>/Downloads/export"
   ```
   Script sẽ:
   - kiểm tra `best.onnx` đúng định dạng backend cần;
   - sao lưu model cũ vào `models/backup/<phiên bản cũ>/`;
   - chép `best.pt`, `best.onnx` mới vào `models/`;
   - ghi phiên bản mới (v2.0, v3.0, ...) cùng chỉ số thật vào `models/model_registry.json`
     để trang Admin → tab huấn luyện lại hiển thị.
3. Chạy backend ở máy, upload 10–20 ảnh thật (đủ 4 bệnh và cả ảnh không phải thú cưng) để kiểm tra.
4. Ổn thì đẩy lên:
   ```
   git add models/best.pt models/best.onnx models/model_registry.json
   git commit -m "feat(model): deploy v2.0"
   git push
   ```
   Railway tự build lại với mô hình mới. Vercel (frontend) không cần làm gì.

**Quay lại model cũ:** chép 2 file trong `models/backup/<phiên bản cũ>/` vào `models/`,
trong `models/model_registry.json` đặt `"deployed": true` cho bản cũ và `false` cho bản mới, rồi push.

## Lưu ý

- **Tập test hiện chỉ có ảnh `Khoe_manh`**, nên điểm test thấp và không đại diện. Hãy dựa vào điểm **valid**.
- Không dùng `yolov8m` trở lên: file vượt 100 MB, GitHub không cho push và Railway chạy chậm.
- Ca Bác sĩ đính chính chỉ có nhãn bệnh, chưa có khung tổn thương. Muốn đưa vào train phải khoanh vùng
  (ví dụ trên Roboflow) và gộp vào dataset trước khi nén.
