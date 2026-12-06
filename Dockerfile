FROM python:3.11-slim

RUN apt-get update && apt-get install -y --no-install-recommends \
    libglib2.0-0 libsm6 libxext6 libxrender1 libgl1 \
    && rm -rf /var/lib/apt/lists/*

ENV PYTHONUNBUFFERED=1 \
    AI_BACKEND=onnx

WORKDIR /app

COPY backend/requirements.txt ./backend/requirements.txt
RUN pip install --no-cache-dir --upgrade pip && \
    pip install --no-cache-dir -r backend/requirements.txt

COPY backend ./backend
COPY models/best.onnx ./models/best.onnx
COPY models/yolov8n.onnx ./models/yolov8n.onnx
COPY models/yolov8n-cls.onnx ./models/yolov8n-cls.onnx
COPY models/model_registry.json ./models/model_registry.json
RUN mkdir -p uploads

EXPOSE 8000

CMD ["sh", "-c", "uvicorn backend.main:app --host 0.0.0.0 --port ${PORT:-8000}"]
