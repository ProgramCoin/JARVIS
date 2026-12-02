# Kokoro-82M TTS — a small local neural voice engine that sounds
# markedly more natural than Piper, still CPU-only (ONNX runtime, no
# PyTorch, no GPU) and still faster than real time. The "JARVIS" touch
# is a light post-filter in main.py, not voice cloning.
FROM python:3.12-slim

ENV PYTHONDONTWRITEBYTECODE=1
ENV PYTHONUNBUFFERED=1
ENV DEBIAN_FRONTEND=noninteractive

# Kokoro voice. British male options: bm_george, bm_lewis, bm_daniel,
# bm_fable. Change KOKORO_VOICE in compose.yaml to switch — no rebuild
# needed, all voices live in voices-v1.0.bin.
ENV KOKORO_VOICE=bm_george
ENV KOKORO_LANG=en-gb
ENV KOKORO_MODEL_DIR=/app/models

WORKDIR /app

# ffmpeg: the voice-shaping filter. espeak-ng: phoneme fallback for
# g2p. libsndfile1: soundfile's native backend.
RUN apt-get update \
    && apt-get install -y --no-install-recommends \
        ffmpeg espeak-ng libsndfile1 curl \
    && rm -rf /var/lib/apt/lists/*

COPY requirements.txt .
RUN pip install --no-cache-dir -r requirements.txt

# Bake the model + voices into the image so startup needs no network.
# ~310 MB model + ~27 MB voices.
RUN mkdir -p "${KOKORO_MODEL_DIR}" \
    && curl -fsSL -o "${KOKORO_MODEL_DIR}/kokoro-v1.0.onnx" \
        https://github.com/thewh1teagle/kokoro-onnx/releases/download/model-files-v1.1/kokoro-v1.0.onnx \
    && curl -fsSL -o "${KOKORO_MODEL_DIR}/voices-v1.0.bin" \
        https://github.com/thewh1teagle/kokoro-onnx/releases/download/model-files-v1.1/voices-v1.0.bin

COPY main.py .

EXPOSE 8100

HEALTHCHECK --interval=15s --timeout=5s --start-period=30s --retries=4 \
    CMD python3 -c "import urllib.request; urllib.request.urlopen('http://localhost:8100/health', timeout=3)" || exit 1

CMD ["uvicorn", "main:app", "--host", "0.0.0.0", "--port", "8100"]
