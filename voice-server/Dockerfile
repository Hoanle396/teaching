# Giọng nói: nghe và đọc tiếng Việt trên CPU. Mô hình được tải lần chạy đầu và giữ trong volume.
FROM python:3.12-slim-bookworm
WORKDIR /app
COPY requirements.txt .
RUN pip install --no-cache-dir -r requirements.txt
RUN useradd --create-home --uid 1000 app && mkdir -p models data /home/app/.cache/huggingface && chown -R app:app models data /home/app/.cache
COPY server.py .
USER app
ENV PYTHONUNBUFFERED=1 DATA_DIR=/app/data VOICE_AUTH_URL=http://web:3000/api/voice-auth HF_HUB_DISABLE_TELEMETRY=1
EXPOSE 8765
CMD ["python", "server.py"]
