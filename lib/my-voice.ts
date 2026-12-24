import { openLocalSocket } from "./voice";

const RATE = 48000, MAX_SECONDS = 12;
type Reply = { mine?: boolean; enrolled?: boolean; enrollError?: string };

/** Gửi một yêu cầu tới giọng trên máy và đợi đúng loại trả lời. */
async function request<T>(patience: number, send: object | null, pick: (r: Reply) => T | undefined): Promise<T> {
  const ws = await openLocalSocket(patience);
  try {
    return await new Promise<T>((resolve, reject) => {
      const timer = setTimeout(() => reject(new Error("Giọng trên máy không trả lời. Thử lại sau ít giây.")), 60_000);
      ws.addEventListener("close", () => { clearTimeout(timer); reject(new Error("Mất kết nối tới giọng trên máy.")); });
      let greeted = false;
      ws.addEventListener("message", (e) => {
        if (typeof e.data !== "string") return;
        const reply = JSON.parse(e.data) as Reply;
        // Tin đầu tiên luôn là lời chào {mine}; các yêu cầu khác bỏ qua nó.
        if (send && !greeted) { greeted = true; return; }
        if (reply.enrollError) { clearTimeout(timer); return reject(new Error(reply.enrollError)); }
        const value = pick(reply);
        if (value !== undefined) { clearTimeout(timer); resolve(value); }
      });
      if (send) ws.send(JSON.stringify(send));
    });
  } finally {
    ws.close();
  }
}

export const hasMyVoice = () => request(0, null, (r) => r.mine);
export const forgetMyVoice = () => request(2, { forget: true }, (r) => (r.mine === false ? true : undefined));

/** Đổi bản ghi hay tệp âm thanh bất kỳ thành PCM 48 kHz một kênh rồi tạo giọng. */
export async function enrollMyVoice(recording: Blob): Promise<void> {
  const context = new OfflineAudioContext(1, 1, RATE);
  const audio = await context.decodeAudioData(await recording.arrayBuffer()).catch(() => { throw new Error("Không đọc được tệp âm thanh này."); });
  const length = Math.min(audio.length, RATE * MAX_SECONDS), pcm = new Int16Array(length);
  for (let c = 0; c < audio.numberOfChannels; c++) {
    const data = audio.getChannelData(c);
    for (let i = 0; i < length; i++) pcm[i] += (Math.max(-1, Math.min(1, data[i])) * 32767) / audio.numberOfChannels;
  }
  const bytes = new Uint8Array(pcm.buffer);
  let binary = "";
  for (let i = 0; i < bytes.length; i += 0x8000) binary += String.fromCharCode(...bytes.subarray(i, i + 0x8000));
  await request(2, { enroll: btoa(binary) }, (r) => (r.enrolled ? true : undefined));
}
