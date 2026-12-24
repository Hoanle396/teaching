"""Nghe và nói tiếng Việt ngay trên máy, chỉ phục vụ trang phòng thử ở cùng máy.

Nhận: khung nhị phân là micro PCM16 16 kHz; JSON {speak, id, voice, tag}, {end: id}, {cancel: id}.
Gửi: JSON {partial}, {final, endMs}, {sentence: tag, id} ngay trước âm thanh của câu đó, {done: id}, {warning}; khung nhị phân là 36 byte id + PCM16 48 kHz.
"""
import asyncio
import hashlib
import io
import json
import os
import re
import tarfile
import urllib.request
from concurrent.futures import ThreadPoolExecutor
from pathlib import Path

import numpy as np
import sherpa_onnx
from vieneu import Vieneu
from websockets.asyncio.server import serve
from websockets.exceptions import ConnectionClosed

RATE = 16000
WINDOW = 512
PORT = int(os.environ.get("VOICE_PORT", "8765"))
VOICES = {"Xuân Vĩnh", "Quốc Tuấn", "Quang Sơn", "Minh Triết"}  # khớp SPEAKERS trong lib/voice.ts
DEFAULT_VOICE = "Xuân Vĩnh"
END_SILENCE = 0.6  # giây im lặng để coi là em nói xong
PARTIAL_EVERY = int(0.3 * RATE)
LOOKBACK = int(0.5 * RATE)  # phần đầu câu trước khi bộ dò tiếng nói kịp nhận ra

MODELS = Path(__file__).parent / "models"
STT_DIR = MODELS / "sherpa-onnx-zipformer-vi-30M-int8-2026-02-09"
RELEASE = "https://github.com/k2-fsa/sherpa-onnx/releases/download/asr-models/"


def fetch(name: str, sha256: str) -> bytes:
    print(f"Đang tải {name}...", flush=True)
    with urllib.request.urlopen(RELEASE + name, timeout=60) as r:
        data = r.read()
    if hashlib.sha256(data).hexdigest() != sha256:
        raise SystemExit(f"{name} tải về không khớp mã kiểm tra, dừng lại.")
    return data


def ensure_models() -> None:
    MODELS.mkdir(exist_ok=True)
    vad = MODELS / "silero_vad.onnx"
    if not vad.exists():
        vad.write_bytes(fetch(vad.name, "9e2449e1087496d8d4caba907f23e0bd3f78d91fa552479bb9c23ac09cbb1fd6"))
    if not (STT_DIR / "tokens.txt").exists():
        data = fetch(f"{STT_DIR.name}.tar.bz2", "da8b637947091829d7ee9eda23da2a4ec7caa399233a3f4e34eb719fb2ea6b9b")
        with tarfile.open(fileobj=io.BytesIO(data)) as tar:
            tar.extractall(MODELS, filter="data")


def load_recognizer() -> sherpa_onnx.OfflineRecognizer:
    return sherpa_onnx.OfflineRecognizer.from_transducer(
        encoder=str(STT_DIR / "encoder.int8.onnx"),
        decoder=str(STT_DIR / "decoder.onnx"),
        joiner=str(STT_DIR / "joiner.int8.onnx"),
        tokens=str(STT_DIR / "tokens.txt"),
        num_threads=2,
    )


class Listener:
    """Cắt dòng micro thành từng câu. Chỉ được gọi từ một luồng."""

    def __init__(self, recognizer: sherpa_onnx.OfflineRecognizer):
        self.recognizer = recognizer
        config = sherpa_onnx.VadModelConfig()
        config.silero_vad.model = str(MODELS / "silero_vad.onnx")
        config.silero_vad.min_silence_duration = END_SILENCE
        config.silero_vad.min_speech_duration = 0.2
        config.silero_vad.max_speech_duration = 30
        config.sample_rate = RATE
        self.vad = sherpa_onnx.VoiceActivityDetector(config, buffer_size_in_seconds=60)
        self.pending = np.zeros(0, np.float32)
        self.recent = np.zeros(0, np.float32)
        self.talking = False
        self.since_partial = 0

    def transcribe(self, samples: np.ndarray) -> str:
        stream = self.recognizer.create_stream()
        stream.accept_waveform(RATE, samples)
        self.recognizer.decode_stream(stream)
        return stream.result.text.strip().lower()

    def feed(self, pcm: bytes) -> list[dict]:
        out: list[dict] = []
        samples = np.frombuffer(pcm, np.int16).astype(np.float32) / 32768
        self.pending = np.concatenate([self.pending, samples])
        while len(self.pending) >= WINDOW:
            window, self.pending = self.pending[:WINDOW], self.pending[WINDOW:]
            self.vad.accept_waveform(window)
            self.recent = np.concatenate([self.recent, window])
            if self.vad.is_speech_detected():
                self.talking = True
                self.since_partial += WINDOW
            elif not self.talking:
                self.recent = self.recent[-LOOKBACK:]
            while not self.vad.empty():
                segment = self.vad.front
                end = segment.start + len(segment.samples)
                # Bộ dò hay cắt mất âm đầu, nên đọc cả đoạn có phần lùi lại.
                text = self.transcribe(self.recent if self.talking else np.array(segment.samples, np.float32))
                self.vad.pop()
                self.talking = False
                self.since_partial = 0
                self.recent = self.recent[-LOOKBACK:]
                if text:
                    out.append({"final": text, "endMs": round(end * 1000 / RATE)})
        if self.talking and self.since_partial >= PARTIAL_EVERY:
            self.since_partial = 0
            if text := self.transcribe(self.recent):
                out.append({"partial": text})
        return out


class Speaker:
    """Đọc lần lượt từng câu; hủy được giữa câu."""

    def __init__(self, ws, tts: Vieneu, pool: ThreadPoolExecutor):
        self.ws, self.tts, self.pool = ws, tts, pool
        self.queue: asyncio.Queue[tuple[str, str | None, str, int]] = asyncio.Queue()
        self.cancelled: set[str] = set()

    def frames(self, text: str, voice: str, stream_id: str, loop: asyncio.AbstractEventLoop) -> None:
        for frame in self.tts.infer_stream(text, voice=voice):
            if stream_id in self.cancelled:
                return
            pcm = (np.clip(np.asarray(frame).reshape(-1), -1, 1) * 32767).astype("<i2").tobytes()
            asyncio.run_coroutine_threadsafe(self.ws.send(stream_id.encode() + pcm), loop).result()

    async def run(self) -> None:
        loop = asyncio.get_running_loop()
        while True:
            stream_id, text, voice, tag = await self.queue.get()
            if text is None:
                self.cancelled.discard(stream_id)
                await self.ws.send(json.dumps({"done": stream_id}))
            elif stream_id not in self.cancelled:
                try:
                    await self.ws.send(json.dumps({"sentence": tag, "id": stream_id}))
                    await loop.run_in_executor(self.pool, self.frames, text, voice, stream_id, loop)
                except ConnectionClosed:
                    return
                except Exception as error:  # một câu hỏng không được làm im cả buổi học
                    print(f"Không đọc được: {text!r}: {error!r}", flush=True)
                    await self.ws.send(json.dumps({"warning": "Không đọc được một câu."}))


async def main() -> None:
    ensure_models()
    print("Đang nạp giọng, lần đầu cần tải khoảng vài trăm MB...", flush=True)
    recognizer = load_recognizer()
    tts = Vieneu()
    for _ in tts.infer_stream("Xin chào.", voice=DEFAULT_VOICE):
        pass
    speak_pool, listen_pool = ThreadPoolExecutor(1), ThreadPoolExecutor(1)
    loop = asyncio.get_running_loop()

    async def handle(ws) -> None:
        listener = Listener(recognizer)
        speaker = Speaker(ws, tts, speak_pool)
        speaking = asyncio.create_task(speaker.run())
        active: set[str] = set()
        try:
            async for message in ws:
                if isinstance(message, bytes):
                    for event in await loop.run_in_executor(listen_pool, listener.feed, message):
                        await ws.send(json.dumps(event))
                    continue
                data = json.loads(message)
                if "speak" in data:
                    active.add(data["id"])
                    speaker.queue.put_nowait((data["id"], data["speak"], data["voice"] if data.get("voice") in VOICES else DEFAULT_VOICE, int(data.get("tag", 0))))
                elif "end" in data:
                    speaker.queue.put_nowait((data["end"], None, "", 0))
                elif "cancel" in data:
                    speaker.cancelled.add(data["cancel"])
        except ConnectionClosed:
            pass
        finally:
            speaker.cancelled |= active
            speaking.cancel()

    # Chỉ nhận trang chạy trên chính máy này; trang web lạ không mở được micro hay loa qua đây.
    local_page = re.compile(r"http://(localhost|127\.0\.0\.1)(:\d+)?")
    async with serve(handle, "127.0.0.1", PORT, origins=[local_page], max_size=1_000_000):
        print("Sẵn sàng. Mở phòng thử và chọn giọng “Trên máy này”.", flush=True)
        await asyncio.Future()


if __name__ == "__main__":
    try:
        asyncio.run(main())
    except KeyboardInterrupt:
        pass
