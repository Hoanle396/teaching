import { Pacer } from "./pacer.ts";

/** Các bộ giọng cùng một giao diện để so sánh công bằng. Mọi mốc thời gian theo performance.now(). */
export type VoiceHandlers = {
  onPartial(text: string): void;
  onUtterance(text: string, speechEndedAt: number): void;
  onAudioStart(at: number): void;
  onAudioEnd(): void;
  /** Câu mang số `tag` bắt đầu phát ra loa. */
  onSentence(tag: number): void;
  /** Lỗi làm phiên giọng nói không dùng tiếp được. */
  onFatal(message: string): void;
  onWarning(message: string): void;
  /** Người đọc đang chọn; hỏi lại trước mỗi câu để đổi được giữa buổi. */
  speaker(): SpeakerId;
};

/** Giọng nam của VieNeu-TTS. Tên phải khớp danh sách trong voice-server/server.py. */
export const SPEAKERS = [
  { id: "Xuân Vĩnh", label: "Thầy Vĩnh, miền Bắc" },
  { id: "Quốc Tuấn", label: "Thầy Tuấn, miền Bắc" },
  { id: "Quang Sơn", label: "Thầy Sơn, miền Trung" },
  { id: "Minh Triết", label: "Thầy Triết, miền Nam" },
  { id: "Giọng của tôi", label: "Giọng của tôi" },
] as const;
/** Giọng nhân bản từ bản ghi của người dùng; chỉ có sau khi đã ghi. */
export const MY_VOICE = "Giọng của tôi";
export type SpeakerId = (typeof SPEAKERS)[number]["id"];

/** Mới mở thì mic tắt, loa bật. */
export interface Voice {
  /** Ngắt lời bằng giọng cần khử tiếng vọng; giọng của trình duyệt không bảo đảm được. */
  readonly canBargeIn: boolean;
  speak(sentence: string, tag: number): void;
  /** Độ to của tiếng thầy lúc này, từ 0 đến 1, để nhân vật cử động miệng. */
  level(): number;
  /** Tiếng thầy lẫn tiếng em cho thanh tra nghe; null nếu trình duyệt không cho lấy tiếng. */
  mix(): MediaStream | null;
  endSpeech(): void;
  cancelSpeech(): void;
  /** Tắt là ngừng thu hẳn, đèn mic của máy cũng tắt. Ném lỗi nếu không mở được mic. */
  setMic(on: boolean): Promise<void>;
  setSound(on: boolean): void;
  /** Tốc độ nói của thầy: 1 là bình thường. Có tác dụng từ câu kế tiếp. */
  setTempo(tempo: number): void;
  close(): void;
}

const NODS = new Set(["dạ", "vâng", "ừ", "ừm", "ừa", "ờ", "ờm", "à", "ạ"]);
/** Tiếng đệm khi em đang nghe theo, như "dạ" hay "vâng ạ". "Rồi" và "hiểu rồi" là câu trả lời nên không tính. */
export const isNod = (text: string) => text.normalize("NFC").toLowerCase().split(/[\s.,!]+/).filter(Boolean).every((word) => NODS.has(word));

export type EngineId = "local" | "browser" | "soniox";
export const ENGINES: { id: EngineId; label: string; privacy: string }[] = [
  { id: "local", label: "Giọng của thầy (miễn phí)", privacy: "Giọng nói được xử lý ngay trên máy đang chạy app, không gửi cho bên thứ ba." },
  { id: "browser", label: "Của trình duyệt (miễn phí)", privacy: "Khi bật micro, giọng nói được gửi tới hãng làm trình duyệt (Google, Microsoft hoặc Apple) để nhận dạng." },
  { id: "soniox", label: "Soniox (trả phí)", privacy: "Khi bật micro, giọng nói được gửi tới Soniox để nhận dạng." },
];

export function openVoice(engine: EngineId, handlers: VoiceHandlers): Promise<Voice> {
  if (engine === "browser") return openBrowserVoice(handlers);
  return openStreamingVoice(handlers, engine === "local" ? connectLocal : connectSoniox);
}

// ---------- Trình duyệt ----------

type RecognitionResultEvent = { resultIndex: number; results: ArrayLike<ArrayLike<{ transcript: string }> & { isFinal: boolean }> };
type Recognition = {
  lang: string; continuous: boolean; interimResults: boolean;
  onresult: ((e: RecognitionResultEvent) => void) | null;
  onerror: ((e: { error: string }) => void) | null;
  onend: (() => void) | null;
  start(): void; stop(): void; abort(): void;
};

/** iPhone chỉ cho trang phát tiếng nếu lần đầu nằm ngay trong cú chạm của người dùng. */
export function unlockSpeech() {
  if ("speechSynthesis" in window) speechSynthesis.speak(new SpeechSynthesisUtterance(""));
}

async function vietnameseVoice(): Promise<SpeechSynthesisVoice | undefined> {
  const find = () => {
    const voices = speechSynthesis.getVoices().filter((v) => v.lang.replace("_", "-").startsWith("vi"));
    // Giọng nam có tên trên Edge ("NamMinh") và Windows ("An"); gia sư xưng thầy nên ưu tiên.
    return voices.find((v) => /nam\s?minh/i.test(v.name)) ?? voices.find((v) => /\bAn\b/.test(v.name)) ?? voices[0];
  };
  if (speechSynthesis.getVoices().length === 0) {
    await new Promise<void>((resolve) => {
      speechSynthesis.addEventListener("voiceschanged", () => resolve(), { once: true });
      setTimeout(resolve, 1500);
    });
  }
  return find();
}

async function openBrowserVoice(h: VoiceHandlers): Promise<Voice> {
  const Ctor = (window as unknown as { webkitSpeechRecognition?: new () => Recognition }).webkitSpeechRecognition;
  const voice = await vietnameseVoice();
  if (!voice) throw new Error("Máy chưa có giọng đọc tiếng Việt, nên em đọc lời giảng trên vở nhé. Trên máy tính, mở bằng Microsoft Edge sẽ có sẵn.");

  let closed = false;
  let lastHeardAt = 0;
  let pending = 0;
  let ended = true;
  let started = false;
  let generation = 0;
  let deafUntil = 0;
  let listening = false;
  let volume = 1;
  let tempo = 1;
  let queue: { sentence: string; tag: number }[] = [];

  const rec = Ctor ? new Ctor() : null;
  let running = false;
  const run = () => { if (rec && !closed && listening && !running) { running = true; rec.start(); } };
  if (rec) {
  rec.lang = "vi-VN";
  rec.continuous = true;
  rec.interimResults = true;
  rec.onresult = (e) => {
    // Khi loa đang đọc, micro nghe lại chính lời gia sư.
    if (pending > 0 || performance.now() < deafUntil) return;
    let interim = "";
    for (let i = e.resultIndex; i < e.results.length; i++) {
      const text = e.results[i][0].transcript.trim();
      if (e.results[i].isFinal) {
        if (text) h.onUtterance(text, lastHeardAt || performance.now());
        lastHeardAt = 0;
      } else interim += ` ${text}`;
    }
    if (interim.trim()) {
      lastHeardAt = performance.now();
      h.onPartial(interim.trim());
    }
  };
  rec.onerror = (e) => {
    if (e.error === "no-speech" || e.error === "aborted") return;
    closed = true;
    h.onFatal(e.error === "not-allowed" ? "Chưa được phép dùng mic. Bấm biểu tượng cạnh thanh địa chỉ để cho phép." : `Nhận giọng của Chrome báo lỗi: ${e.error}.`);
  };
  rec.onend = () => { running = false; setTimeout(run, 150); };
  }

  const settle = () => {
    if (pending === 0 && ended && started) {
      started = false;
      deafUntil = performance.now() + 400;
      h.onAudioEnd();
    }
  };

  /** Chrome không đổi được âm lượng hay tốc độ của câu đang đọc, nên đọc lại từ câu đó. */
  const reread = () => {
    const rest = queue, wasEnded = ended;
    if (!rest.length) return;
    generation++;
    pending = 0;
    queue = [];
    speechSynthesis.cancel();
    rest.forEach(read);
    ended = wasEnded;
  };

  const read = ({ sentence, tag }: { sentence: string; tag: number }) => {
      const mine = generation;
      const u = new SpeechSynthesisUtterance(sentence);
      u.voice = voice;
      u.lang = "vi-VN";
      u.volume = volume;
      u.rate = tempo;
      queue.push({ sentence, tag });
      pending++;
      ended = false;
      u.onstart = () => {
        if (mine !== generation) return;
        h.onSentence(tag);
        if (started) return;
        started = true;
        h.onAudioStart(performance.now());
      };
      const done = () => { if (mine === generation) { pending--; queue.shift(); settle(); } };
      u.onend = done;
      u.onerror = (e) => {
        if (mine === generation) h.onWarning(`Không đọc được một câu (${e.error}).`);
        started = true;
        done();
      };
      speechSynthesis.speak(u);
  };

  return {
    canBargeIn: false,
    speak: (sentence, tag) => read({ sentence, tag }),
    // Trình duyệt không cho đo âm lượng giọng đọc của nó, nên cho miệng cử động theo nhịp nói.
    level: () => (pending > 0 && started ? 0.35 + 0.35 * Math.sin(performance.now() / 70) * Math.sin(performance.now() / 190) : 0),
    mix: () => null,
    endSpeech() { ended = true; settle(); },
    async setMic(on) {
      if (on && !rec) throw new Error("Trình duyệt này không nghe được giọng nói. Em gõ cho thầy, hoặc mở bằng Chrome hay Edge.");
      listening = on;
      if (on) run(); else rec?.stop();
    },
    setSound(on) { volume = on ? 1 : 0; reread(); },
    setTempo(value) { tempo = value; reread(); },
    cancelSpeech() {
      generation++;
      queue = [];
      pending = 0;
      ended = true;
      started = false;
      deafUntil = performance.now() + 400;
      speechSynthesis.cancel();
    },
    close() { closed = true; generation++; rec?.abort(); speechSynthesis.cancel(); },
  };
}

// ---------- Giọng qua WebSocket: micro và loa dùng chung ----------

const MIC_RATE = 16000;
/** Tốc độ đọc tiếng Việt đo được là 17 đến 20 chữ cái mỗi giây; lấy hơi chậm để ước dài hơn thực tế. */
const CHARS_PER_SECOND = 16;

/** Phần khác nhau giữa các dịch vụ: gửi PCM đi, nhận chữ và PCM về. */
type Link = {
  playRate: number;
  sendMic(pcm: ArrayBuffer): void;
  startStream(id: string): void;
  sendText(id: string, text: string, tag: number): void;
  endStream(id: string): void;
  cancelStream(id: string): void;
};
type LinkEvents = {
  onPartial(text: string): void;
  /** `endMs` tính từ mẫu âm thanh đầu tiên đã gửi. */
  onFinal(text: string, endMs: number): void;
  onAudio(id: string, pcm: Float32Array<ArrayBuffer>): void;
  /** Âm thanh nhận sau lời báo này thuộc về câu `tag`, tới khi có `onSentenceEnd`. */
  onSentence(id: string, tag: number): void;
  onSentenceEnd(id: string): void;
  /** Dành cho dịch vụ không cho biết ranh giới câu: coi như câu `tag` bắt đầu ngay. */
  onSentenceNow(id: string, tag: number): void;
  /** Số giây tiếng máy chủ tạo được trong mỗi giây, đo lúc khởi động. */
  onSpeed(speed: number): void;
  onStreamDone(id: string): void;
  onWarning(message: string): void;
  onFatal(message: string): void;
  speaker(): SpeakerId;
};
type Connect = (events: LinkEvents, cleanups: (() => void)[]) => Promise<Link>;

function opened(ws: WebSocket, failure: string): Promise<void> {
  return new Promise((resolve, reject) => {
    ws.addEventListener("open", () => resolve(), { once: true });
    ws.addEventListener("close", () => reject(new Error(failure)), { once: true });
  });
}

function pcm16ToFloat(bytes: Uint8Array): Float32Array<ArrayBuffer> {
  const view = new DataView(bytes.buffer, bytes.byteOffset, bytes.byteLength);
  const out = new Float32Array(Math.floor(bytes.byteLength / 2));
  for (let i = 0; i < out.length; i++) out[i] = view.getInt16(i * 2, true) / 32768;
  return out;
}

async function openStreamingVoice(h: VoiceHandlers, connect: Connect): Promise<Voice> {
  let closed = false;
  const cleanups: (() => void)[] = [];
  const close = () => { closed = true; for (const c of cleanups.splice(0)) c(); };

  let mic: { media: MediaStream; node: MediaStreamAudioSourceNode } | null = null;
  let micWanted = false;
  let sentMs = 0; // thời lượng âm thanh đã gửi, là gốc của mốc thời gian dịch vụ trả về
  let audioOrigin: number | null = null;
  let stream = "";
  let received = true;
  let heardFirst = false;
  let out: AudioContext | undefined;
  let loudness: GainNode | undefined;
  let teacher: GainNode | undefined; // tiếng thầy trước nút loa, nên tắt loa thì thanh tra vẫn nghe được
  let pacer: Pacer | undefined;
  let speed: number | undefined;
  const lengths = new Map<number, number>(); // độ dài ước chừng của từng câu, tính bằng giây
  // Kèm thời điểm phát, để bỏ đúng những gì chưa phát khi đổi tốc độ nói.
  const timers = new Map<ReturnType<typeof setTimeout>, number>();
  const sources = new Map<AudioBufferSourceNode, number>();
  const settle = () => {
    if (stream && received && pacer?.empty && sources.size === 0) { stream = ""; h.onAudioEnd(); }
  };

  try {
    const releaseMic = () => {
      mic?.node.disconnect();
      mic?.media.getTracks().forEach((t) => t.stop());
      mic = null;
    };
    cleanups.push(releaseMic);

    const link = await connect({
      onPartial: h.onPartial,
      onFinal: (text, endMs) => h.onUtterance(text, (audioOrigin ?? performance.now() - endMs) + endMs),
      onAudio(id, pcm) { if (id === stream && pcm.length) pacer?.push(pcm); },
      onSentence(id, tag) { if (id === stream) pacer?.sentence(tag, lengths.get(tag) ?? 0); },
      onSentenceEnd(id) { if (id === stream) pacer?.endSentence(); },
      onSentenceNow(id, tag) { if (id === stream) h.onSentence(tag); },
      onSpeed(value) { speed = value; pacer?.serverSpeed(value); },
      onStreamDone(id) { if (id === stream) { received = true; pacer?.endSentence(); settle(); } },
      onWarning: h.onWarning,
      speaker: h.speaker,
      onFatal(message) { if (!closed) { close(); h.onFatal(message); } },
    }, cleanups);

    out = new AudioContext({ sampleRate: link.playRate });
    loudness = out.createGain();
    loudness.connect(out.destination);
    teacher = out.createGain();
    teacher.connect(loudness);
    const meter = out.createAnalyser();
    meter.fftSize = 512;
    teacher.connect(meter);
    const samples = new Float32Array(meter.fftSize);
    const room = out.createMediaStreamDestination();
    teacher.connect(room);
    let micToRoom: MediaStreamAudioSourceNode | null = null;
    cleanups.push(() => timers.forEach((_, t) => clearTimeout(t)));
    const speaker = out;
    pacer = new Pacer({
      now: () => speaker.currentTime,
      play(pcm, at, tag) {
        const buffer = speaker.createBuffer(1, pcm.length, speaker.sampleRate);
        buffer.copyToChannel(pcm, 0);
        const node = speaker.createBufferSource();
        node.buffer = buffer;
        node.connect(teacher!);
        const wait = Math.max(0, (at - speaker.currentTime) * 1000);
        if (!heardFirst) {
          heardFirst = true;
          h.onAudioStart(performance.now() + wait + (speaker.outputLatency || 0) * 1000);
        }
        if (tag !== null) {
          const timer = setTimeout(() => { timers.delete(timer); h.onSentence(tag); }, wait);
          timers.set(timer, at);
        }
        sources.set(node, at);
        node.onended = () => { sources.delete(node); settle(); };
        node.start(at);
      },
      drop(from) {
        for (const [node, at] of sources) if (at >= from) { node.onended = null; node.stop(); sources.delete(node); }
        for (const [timer, at] of timers) if (at >= from) { clearTimeout(timer); timers.delete(timer); }
      },
    }, link.playRate, speed);
    const micContext = new AudioContext({ sampleRate: MIC_RATE });
    cleanups.push(() => void out?.close(), () => void micContext.close());
    await micContext.audioWorklet.addModule("/pcm-worklet.js");
    const worklet = new AudioWorkletNode(micContext, "pcm-worklet", { numberOfOutputs: 0 });
    worklet.port.onmessage = (e: MessageEvent<ArrayBuffer>) => {
      if (closed || !mic) return;
      const chunkMs = (e.data.byteLength / 2 / MIC_RATE) * 1000;
      audioOrigin ??= performance.now() - chunkMs - sentMs;
      sentMs += chunkMs;
      link.sendMic(e.data);
    };
    await Promise.all([out.resume(), micContext.resume()]);

    return {
      canBargeIn: true,
      level() {
        meter.getFloatTimeDomainData(samples);
        return Math.min(1, Math.sqrt(samples.reduce((s, v) => s + v * v, 0) / samples.length) * 6);
      },
      mix: () => room.stream,
      speak(sentence, tag) {
        if (!stream) {
          stream = crypto.randomUUID();
          heardFirst = false;
          received = false;
          link.startStream(stream);
        }
        if (received) return;
        lengths.set(tag, sentence.length / CHARS_PER_SECOND);
        link.sendText(stream, sentence, tag);
      },
      endSpeech() { if (stream && !received) link.endStream(stream); },
      cancelSpeech() {
        if (stream && !received) link.cancelStream(stream);
        stream = "";
        received = true;
        for (const s of sources.keys()) { s.onended = null; s.stop(); }
        sources.clear();
        timers.forEach((_, t) => clearTimeout(t));
        timers.clear();
        lengths.clear();
        pacer?.clear();
      },
      async setMic(on) {
        micWanted = on;
        if (!on) {
          if (!mic) return;
          releaseMic();
          micToRoom?.disconnect();
          micToRoom = null;
          // Thêm một khoảng lặng để câu đang nói dở được chốt thay vì treo tới lần bật mic sau.
          const quiet = new Int16Array(MIC_RATE * 1.2);
          sentMs += 1200;
          link.sendMic(quiet.buffer);
          return;
        }
        if (mic) return;
        const media = await navigator.mediaDevices.getUserMedia({ audio: { echoCancellation: true, noiseSuppression: true, autoGainControl: true } })
          .catch(() => { throw new Error("Chưa mở được mic. Cho phép mic ở biểu tượng cạnh thanh địa chỉ, hoặc kiểm tra mic đã cắm chưa."); });
        if (closed || !micWanted || mic) return media.getTracks().forEach((t) => t.stop());
        audioOrigin = null;
        mic = { media, node: micContext.createMediaStreamSource(media) };
        mic.node.connect(worklet);
        micToRoom = out!.createMediaStreamSource(media);
        micToRoom.connect(room);
      },
      setTempo(tempo) { pacer?.setSpeed(tempo); },
      setSound(on) { loudness!.gain.value = on ? 1 : 0; },
      close,
    };
  } catch (error) {
    close();
    throw error;
  }
}

// ---------- Trên máy này (voice-server/server.py) ----------

type LocalMessage = { partial?: string; final?: string; endMs?: number; done?: string; sentence?: number; sentenceEnd?: number; speed?: number; id?: string; warning?: string };
const STREAM_ID_BYTES = 36;

/** Lúc phát triển thì nối thẳng tới voice-server; khi chạy thật thì đi qua cùng địa chỉ web để có HTTPS và mã vào lớp. */
const voiceUrl = () => (process.env.NODE_ENV === "production" ? `${location.protocol === "https:" ? "wss" : "ws"}://${location.host}/voice` : "ws://127.0.0.1:8765");

/** Giọng nạp mất chừng 10 giây sau khi chạy `pnpm dev`, nên đợi thay vì báo lỗi ngay. */
export async function openLocalSocket(patience = 14): Promise<WebSocket> {
  for (let tries = 0; ; tries++) {
    const ws = new WebSocket(voiceUrl());
    try {
      await opened(ws, "Giọng của thầy chưa sẵn sàng. Đợi một phút rồi thử lại, hoặc đổi giọng trong Cài đặt.");
      return ws;
    } catch (error) {
      if (tries >= patience) throw error;
      await new Promise((r) => setTimeout(r, 1000));
    }
  }
}

const connectLocal: Connect = async (events, cleanups) => {
  const ws = await openLocalSocket();
  ws.binaryType = "arraybuffer";
  cleanups.push(() => ws.close());
  ws.addEventListener("close", () => events.onFatal("Mất kết nối tới giọng của thầy. Bật lại mic để thử tiếp."));
  ws.onmessage = (e: MessageEvent<string | ArrayBuffer>) => {
    if (typeof e.data !== "string") {
      // 36 byte đầu là mã lượt nói, phần còn lại là PCM.
      const id = new TextDecoder().decode(e.data.slice(0, STREAM_ID_BYTES));
      return events.onAudio(id, pcm16ToFloat(new Uint8Array(e.data, STREAM_ID_BYTES)));
    }
    const msg = JSON.parse(e.data) as LocalMessage;
    if (msg.warning) events.onWarning(msg.warning);
    if (msg.partial) events.onPartial(msg.partial);
    if (msg.final) events.onFinal(msg.final, msg.endMs ?? 0);
    if (msg.speed) events.onSpeed(msg.speed);
    if (msg.sentence !== undefined && msg.id) events.onSentence(msg.id, msg.sentence);
    if (msg.sentenceEnd !== undefined && msg.id) events.onSentenceEnd(msg.id);
    if (msg.done) events.onStreamDone(msg.done);
  };
  const send = (data: object) => { if (ws.readyState === WebSocket.OPEN) ws.send(JSON.stringify(data)); };
  return {
    playRate: 48000,
    sendMic: (pcm) => { if (ws.readyState === WebSocket.OPEN) ws.send(pcm); },
    startStream() {},
    sendText: (id, text, tag) => send({ speak: text, id, tag, voice: events.speaker() }),
    endStream: (id) => send({ end: id }),
    cancelStream: (id) => send({ cancel: id }),
  };
};

// ---------- Soniox ----------

const TTS_RATE = 24000;
type SttMessage = { tokens?: { text: string; is_final: boolean; end_ms?: number }[]; error_message?: string };
type TtsMessage = { stream_id?: string; audio?: string; terminated?: boolean; error_message?: string };

const connectSoniox: Connect = async (events, cleanups) => {
  const res = await fetch("/api/soniox-key", { method: "POST" });
  const keys = await res.json();
  if (!res.ok) throw new Error(keys.error);

  const stt = new WebSocket("wss://stt-rt.soniox.com/transcribe-websocket", ["soniox-api-key", keys.stt]);
  const tts = new WebSocket("wss://tts-rt.soniox.com/tts-websocket", ["soniox-api-key", keys.tts]);
  cleanups.push(() => stt.close(), () => tts.close());
  await Promise.all([stt, tts].map((ws) => opened(ws, "Không kết nối được tới Soniox.")));
  for (const ws of [stt, tts]) ws.addEventListener("close", () => events.onFatal("Mất kết nối tới Soniox. Bật lại mic để tiếp tục."));

  let finalText = "";
  let lastEndMs = 0;
  stt.onmessage = (e) => {
    const msg = JSON.parse(e.data) as SttMessage;
    if (msg.error_message) return events.onFatal(`Soniox (nghe): ${msg.error_message}`);
    let partial = "";
    for (const t of msg.tokens ?? []) {
      if (t.is_final && t.text === "<end>") {
        const text = finalText.trim();
        finalText = "";
        if (text) events.onFinal(text, lastEndMs);
        continue;
      }
      if (t.is_final) finalText += t.text; else partial += t.text;
      if (t.end_ms !== undefined && t.text.trim()) lastEndMs = t.end_ms;
    }
    const heard = (finalText + partial).trim();
    if (heard) events.onPartial(heard);
  };
  stt.send(JSON.stringify({
    model: "stt-rt-v6", audio_format: "pcm_s16le", sample_rate: MIC_RATE, num_channels: 1,
    language_hints: ["vi"], enable_endpoint_detection: true, endpoint_latency_adjustment_level: 2, max_endpoint_delay_ms: 1000,
    context: {
      general: [{ key: "domain", value: "Toán lớp 12" }, { key: "topic", value: "Học sinh Việt Nam trao đổi với gia sư" }],
      terms: ["nguyên hàm", "tích phân", "đạo hàm", "cực trị", "đồng biến", "nghịch biến", "tiệm cận", "vectơ", "pháp tuyến", "chỉ phương", "mặt cầu", "phương sai", "độ lệch chuẩn", "căn bậc hai", "lốc nê pe", "x bình", "đê x", "xác suất"],
    },
  }));

  tts.onmessage = (e) => {
    const msg = JSON.parse(e.data) as TtsMessage;
    if (msg.error_message) events.onWarning(`Soniox (nói): ${msg.error_message}`);
    if (!msg.stream_id) return;
    if (msg.audio) events.onAudio(msg.stream_id, pcm16ToFloat(Uint8Array.from(atob(msg.audio), (c) => c.charCodeAt(0))));
    if (msg.terminated) events.onStreamDone(msg.stream_id);
  };
  const send = (data: object) => { if (tts.readyState === WebSocket.OPEN) tts.send(JSON.stringify(data)); };
  const keepAlive = setInterval(() => {
    send({ keep_alive: true });
    // Khi mic tắt không có âm thanh gửi đi, và Soniox đóng phiên nghe sau 20 giây im lặng.
    if (stt.readyState === WebSocket.OPEN) stt.send(JSON.stringify({ type: "keepalive" }));
  }, 10000);
  cleanups.push(() => clearInterval(keepAlive));
  return {
    playRate: TTS_RATE,
    sendMic: (pcm) => { if (stt.readyState === WebSocket.OPEN) stt.send(pcm); },
    startStream: (id) => send({ stream_id: id, model: "tts-rt-v2", language: "vi", voice: keys.voice, audio_format: "pcm_s16le", sample_rate: TTS_RATE }),
    sendText(id, text, tag) {
      send({ stream_id: id, text: `${text} `, text_end: false });
      // Soniox không báo ranh giới câu, nên bảng hiện ngay khi gửi câu đi.
      setTimeout(() => events.onSentenceNow(id, tag), 0);
    },
    endStream: (id) => send({ stream_id: id, text: "", text_end: true }),
    cancelStream: (id) => send({ stream_id: id, cancel: true }),
  };
};
