"""Nghe và nói tiếng Việt ngay trên máy, chỉ phục vụ trang phòng thử ở cùng máy.

Nhận: khung nhị phân là micro PCM16 16 kHz; JSON {speak, id, voice, tag}, {end: id}, {cancel: id},
{enroll: PCM16 48 kHz dạng base64}, {forget: true}.
Gửi: JSON {mine: có giọng riêng chưa} khi vừa nối, {enrolled: true} hoặc {enrollError} sau khi ghi giọng, {partial}, {final, endMs}, {speed} là số giây tiếng tạo được mỗi giây, {sentence: tag, id} ngay trước và {sentenceEnd: tag, id} ngay sau âm thanh của một câu, {done: id}, {warning}; khung nhị phân là 36 byte id + PCM16 48 kHz.
"""
import asyncio
import base64
import hashlib
import io
import json
import os
import re
import tarfile
import time
import urllib.error
import urllib.request
from concurrent.futures import ThreadPoolExecutor
from pathlib import Path

import numpy as np
import sherpa_onnx
import soundfile
from vieneu import Vieneu
from websockets.asyncio.server import serve
from websockets.exceptions import ConnectionClosed

RATE = 16000
WINDOW = 512
# Có giá trị khi chạy trong Docker: mỗi kết nối phải được trang web xác nhận qua địa chỉ này.
AUTH_URL = os.environ.get("VOICE_AUTH_URL")
PORT = int(os.environ.get("VOICE_PORT", "8765"))
VOICES = {"Xuân Vĩnh", "Quốc Tuấn", "Quang Sơn", "Minh Triết"}  # khớp SPEAKERS trong lib/voice.ts
DEFAULT_VOICE = "Xuân Vĩnh"
MINE = "Giọng của tôi"
MINE_FILE = Path(os.environ.get("DATA_DIR", Path(__file__).parent.parent / "data")) / "voice" / "giong-cua-toi.wav"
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
                    await self.ws.send(json.dumps({"sentenceEnd": tag, "id": stream_id}))
                except ConnectionClosed:
                    return
                except Exception as error:  # một câu hỏng không được làm im cả buổi học
                    print(f"Không đọc được: {text!r}: {error!r}", flush=True)
                    await self.ws.send(json.dumps({"warning": "Không đọc được một câu."}))


def role_of(cookie: str) -> str | None:
    """Hỏi trang web xem người vừa nối là ai: "student", "inspector", hoặc None nếu chưa nhập mã."""
    try:
        with urllib.request.urlopen(urllib.request.Request(AUTH_URL, headers={"Cookie": cookie}), timeout=5) as r:
            return r.headers.get("X-Teacher-Role")
    except urllib.error.HTTPError:
        return None


class MyVoice:
    """Một giọng riêng nhân bản từ đoạn ghi âm ngắn, lưu trên máy này để lần sau mở lại vẫn còn."""

    def __init__(self, tts: Vieneu):
        self.tts, self.ready = tts, False
        if MINE_FILE.exists():
            try:
                tts.add_voice(MINE, MINE_FILE)
                self.ready = True
            except Exception as error:
                print(f"Không nạp được giọng riêng: {error!r}", flush=True)

    def enroll(self, encoded: str) -> None:
        samples = np.frombuffer(base64.b64decode(encoded, validate=True), "<i2").astype(np.float32) / 32768
        seconds = len(samples) / 48000
        if not 3 <= seconds <= 15:
            raise ValueError("Đoạn ghi cần dài từ 3 đến 15 giây.")
        # Đo ở các đoạn to nhất để khoảng lặng giữa câu không làm giọng bị coi là nhỏ.
        frames = samples[: len(samples) // 2400 * 2400].reshape(-1, 2400)
        if np.quantile(np.sqrt((frames**2).mean(axis=1)), 0.8) < 0.01:
            raise ValueError("Giọng ghi được quá nhỏ. Bạn nói gần mic hơn rồi ghi lại.")
        MINE_FILE.parent.mkdir(parents=True, exist_ok=True)
        fresh = MINE_FILE.with_suffix(".moi.wav")
        soundfile.write(fresh, samples, 48000, subtype="PCM_16")
        try:
            # Thử trọn một câu trước khi thay giọng cũ, để bản ghi hỏng không làm mất giọng đang dùng.
            sample = self.tts.encode_reference(fresh)
            if sample is None:
                raise ValueError("Không nhận ra giọng nói trong đoạn ghi.")
            if self.ready:
                self.tts.remove_voice(MINE)
                self.ready = False
            self.tts.add_voice(MINE, fresh)
            self.ready = True
            fresh.replace(MINE_FILE)
        finally:
            fresh.unlink(missing_ok=True)

    def forget(self) -> None:
        if self.ready:
            self.tts.remove_voice(MINE)
        self.ready = False
        MINE_FILE.unlink(missing_ok=True)


def load_tts() -> tuple[Vieneu, float]:
    """Nạp bộ đọc với cấu hình nhanh nhất mà CPU này chạy đúng, và đo tốc độ thật."""
    cores = len(os.sched_getaffinity(0)) if hasattr(os, "sched_getaffinity") else None
    # Mặc định thư viện chỉ dùng nửa số nhân, hợp với máy để bàn; máy chủ thuê thì mỗi vCPU đều nên dùng.
    threads = int(os.environ.get("VOICE_THREADS") or (min(cores, 8) if cores else 0))
    try:
        flags = Path("/proc/cpuinfo").read_text()
    except OSError:
        flags = ""
    # Bản int8 nhanh hơn khoảng 1,6 lần nhưng đọc méo tiếng trên CPU không có VNNI.
    precision = os.environ.get("VOICE_PRECISION") or ("int8" if re.search(r"avx512_vnni|avx_vnni", flags) else "fp32")
    tts = Vieneu(precision=precision, threads=threads)
    list(tts.infer_stream("Xin chào.", voice=DEFAULT_VOICE))
    started = time.perf_counter()
    samples = sum(len(np.asarray(f).reshape(-1)) for f in tts.infer_stream("Em tìm giao điểm của hai đường trước, rồi lấy tích phân.", voice=DEFAULT_VOICE))
    speed = samples / 48000 / (time.perf_counter() - started)
    print(f"Tốc độ đọc: {speed:.2f} lần tốc độ nói ({precision}, {threads or 'tự chọn'} luồng, {cores or os.cpu_count()} CPU)", flush=True)
    if speed < 1.2:
        print("Máy này đọc chậm: thầy sẽ nghỉ lâu hơn giữa các câu. Thêm CPU để nói liền mạch.", flush=True)
    return tts, speed


async def main() -> None:
    ensure_models()
    print("Đang nạp giọng, lần đầu cần tải khoảng vài trăm MB...", flush=True)
    recognizer = load_recognizer()
    tts, speed = load_tts()
    mine = MyVoice(tts)
    speak_pool, listen_pool = ThreadPoolExecutor(1), ThreadPoolExecutor(1)
    loop = asyncio.get_running_loop()

    async def handle(ws) -> None:
        role = "inspector"
        if AUTH_URL:
            try:
                role = await asyncio.to_thread(role_of, ws.request.headers.get("Cookie", ""))
            except OSError as error:
                print(f"Không hỏi được trang web: {error!r}", flush=True)
                role = None
            if role is None:
                await ws.close(1008, "Cần mã vào lớp")
                return
        listener = Listener(recognizer)
        speaker = Speaker(ws, tts, speak_pool)
        speaking = asyncio.create_task(speaker.run())
        active: set[str] = set()
        # Trên lớp học chung, chỉ thanh tra được đổi giọng của thầy.
        may_enroll = role == "inspector"
        try:
            await ws.send(json.dumps({"mine": mine.ready, "speed": round(speed, 2)}))
            async for message in ws:
                if isinstance(message, bytes):
                    for event in await loop.run_in_executor(listen_pool, listener.feed, message):
                        await ws.send(json.dumps(event))
                    continue
                data = json.loads(message)
                if "speak" in data:
                    active.add(data["id"])
                    voice = data.get("voice")
                    known = voice in VOICES or (voice == MINE and mine.ready)
                    speaker.queue.put_nowait((data["id"], data["speak"], voice if known else DEFAULT_VOICE, int(data.get("tag", 0))))
                elif not may_enroll and ("enroll" in data or "forget" in data):
                    await ws.send(json.dumps({"enrollError": "Chỉ người phụ trách lớp mới đổi được giọng của thầy."}))
                elif "enroll" in data:
                    # Chạy chung luồng với việc đọc vì hai việc dùng cùng một mô hình.
                    try:
                        await loop.run_in_executor(speak_pool, mine.enroll, data["enroll"])
                        await ws.send(json.dumps({"enrolled": True}))
                    except Exception as error:
                        print(f"Không tạo được giọng riêng: {error!r}", flush=True)
                        await ws.send(json.dumps({"enrollError": str(error) if type(error) is ValueError else "Không tạo được giọng từ đoạn ghi này."}))
                elif "forget" in data:
                    await loop.run_in_executor(speak_pool, mine.forget)
                    await ws.send(json.dumps({"mine": False}))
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
    async with serve(handle, "0.0.0.0" if AUTH_URL else "127.0.0.1", PORT, origins=None if AUTH_URL else [local_page], max_size=3_000_000):
        print("Sẵn sàng. Mở phòng thử và chọn giọng “Trên máy này”.", flush=True)
        await asyncio.Future()


if __name__ == "__main__":
    try:
        asyncio.run(main())
    except KeyboardInterrupt:
        pass
