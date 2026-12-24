"use client";

import { useEffect, useRef, useState } from "react";
import { enrollMyVoice, forgetMyVoice } from "../../lib/my-voice";

const SCRIPT = "Chào em, hôm nay thầy trò mình cùng học toán. Bài này không khó đâu, em cứ bình tĩnh nghĩ từng bước một nhé.";
const LIMIT = 12;

/** Ghi vài giây giọng của mình để thầy nói bằng giọng đó. */
export function MyVoice({ exists, onChange }: { exists: boolean; onChange(exists: boolean): void }) {
  const [open, setOpen] = useState(false);
  const [seconds, setSeconds] = useState(0);
  const [clip, setClip] = useState<Blob | null>(null);
  const [url, setUrl] = useState("");
  const [state, setState] = useState<"idle" | "recording" | "working">("idle");
  const [message, setMessage] = useState("");
  const recorder = useRef<MediaRecorder | null>(null);

  useEffect(() => {
    if (!clip) return setUrl("");
    const next = URL.createObjectURL(clip);
    setUrl(next);
    return () => URL.revokeObjectURL(next);
  }, [clip]);
  useEffect(() => {
    if (state !== "recording") return;
    const from = Date.now();
    const timer = setInterval(() => { const s = (Date.now() - from) / 1000; setSeconds(s); if (s >= LIMIT) recorder.current?.stop(); }, 200);
    return () => clearInterval(timer);
  }, [state]);
  useEffect(() => () => { recorder.current?.stream.getTracks().forEach((t) => t.stop()); }, []);

  async function record() {
    setMessage("");
    setClip(null);
    setSeconds(0);
    try {
      const media = await navigator.mediaDevices.getUserMedia({ audio: { echoCancellation: false, noiseSuppression: false, autoGainControl: true } });
      const r = new MediaRecorder(media), parts: Blob[] = [];
      r.ondataavailable = (e) => parts.push(e.data);
      r.onstop = () => { media.getTracks().forEach((t) => t.stop()); setClip(new Blob(parts, { type: r.mimeType })); setState("idle"); };
      recorder.current = r;
      r.start();
      setState("recording");
    } catch { setMessage("Chưa mở được mic. Cho phép mic ở biểu tượng cạnh thanh địa chỉ rồi thử lại."); }
  }

  async function run(job: () => Promise<unknown>, done: boolean, text: string) {
    setState("working");
    setMessage("");
    try {
      await job();
      setClip(null);
      setMessage(text);
      onChange(done);
    } catch (e) { setMessage((e as Error).message); }
    setState("idle");
  }

  if (!open) return <button type="button" onClick={() => setOpen(true)}>{exists ? "Ghi lại giọng của tôi" : "Dùng giọng của tôi"}</button>;
  return (
    <fieldset className="my-voice" disabled={state === "working"}>
      <legend>Giọng của tôi</legend>
      <p>Đọc to đoạn này, tự nhiên như đang giảng bài, ở chỗ yên tĩnh:</p>
      <blockquote>{SCRIPT}</blockquote>
      <div className="steps">
        {state === "recording"
          ? <button type="button" className="stop" onClick={() => recorder.current?.stop()}>Dừng ghi, {Math.floor(seconds)} giây</button>
          : <button type="button" className={clip ? "" : "solid"} onClick={() => void record()}>{clip ? "Ghi lại" : "Bắt đầu ghi"}</button>}
        <label className="file">Chọn tệp ghi âm<input type="file" accept="audio/*" onChange={(e) => { const f = e.target.files?.[0]; e.target.value = ""; if (f) { setMessage(""); setClip(f); } }} /></label>
      </div>
      {url && <><audio controls src={url} /><button type="button" className="solid" onClick={() => void run(() => enrollMyVoice(clip!), true, "Xong. Bấm Nghe thử để nghe thầy nói bằng giọng của bạn.")}>{state === "working" ? "Đang tạo giọng" : "Dùng giọng này"}</button></>}
      {message && <p role="status" className="voice-note">{message}</p>}
      <p>Bản ghi chỉ nằm trên máy đang chạy app. Chỉ ghi giọng của chính bạn, hoặc của người đã đồng ý.</p>
      {exists && <button type="button" className="quiet" onClick={() => { if (confirm("Xóa giọng của tôi và bản ghi đã lưu?")) void run(forgetMyVoice, false, "Đã xóa giọng và bản ghi."); }}>Xóa giọng của tôi</button>}
    </fieldset>
  );
}
