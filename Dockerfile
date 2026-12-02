FROM python:3.11-slim

# Cài thư viện hệ thống tối thiểu cho OpenCV & Ultralytics
RUN apt-get update && apt-get install -y --no-install-recommends \
    libglib2.0-0 libsm6 libxext6 libxrender1 libgl1 \
    && rm -rf /var/lib/apt/lists/*

# Tạo user chuẩn cho Hugging Face Spaces (UID 1000)
RUN useradd -m -u 1000 user
USER user
ENV HOME=/home/user \
    PATH=/home/user/.local/bin:$PATH \
    PYTHONUNBUFFERED=1 \
    YOLO_CONFIG_DIR=/tmp/Ultralytics

WORKDIR $HOME/app

# Cài PyTorch bản CPU (nhẹ hơn bản CUDA ~2 GB, build siêu nhanh)
COPY --chown=user backend/requirements.txt ./backend/requirements.txt
RUN pip install --no-cache-dir --upgrade pip && \
    pip install --no-cache-dir torch torchvision --index-url https://download.pytorch.org/whl/cpu && \
    pip install --no-cache-dir -r backend/requirements.txt

# Copy mã nguồn Backend và trọng số AI đã huấn luyện
COPY --chown=user backend ./backend
COPY --chown=user models ./models

# Tạo sẵn thư mục lưu ảnh tạm
RUN mkdir -p uploads

# Tải sẵn 2 model Gatekeeper nhẹ (yolov8n.pt & yolov8n-cls.pt) lúc build để chạy không bị trễ
RUN python -c "from ultralytics import YOLO; YOLO('yolov8n.pt'); YOLO('yolov8n-cls.pt')"

EXPOSE 7860

# Hugging Face Spaces yêu cầu lắng nghe ở cổng 7860
CMD ["uvicorn", "backend.main:app", "--host", "0.0.0.0", "--port", "7860"]
