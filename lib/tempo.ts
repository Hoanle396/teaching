/**
 * Nói nhanh hơn mà không đổi cao độ (WSOLA): bỏ bớt từng mẩu rất ngắn, và nối ở chỗ hai sóng âm khớp nhau nhất.
 * Phát nhanh kiểu thường sẽ làm giọng thầy the thé.
 */
export class Tempo {
  private speed: number;
  private hop: number;
  private search: number;
  private buffer: Float32Array<ArrayBuffer> = new Float32Array(0);
  private last = -1;
  private next = 0;

  constructor(speed: number, sampleRate: number) {
    this.speed = speed;
    this.hop = Math.round(sampleRate * 0.015);
    this.search = Math.round(sampleRate * 0.01);
  }

  push(pcm: Float32Array<ArrayBuffer>): Float32Array<ArrayBuffer> {
    if (this.speed === 1) return pcm;
    const joined = new Float32Array(this.buffer.length + pcm.length);
    joined.set(this.buffer);
    joined.set(pcm, this.buffer.length);
    this.buffer = joined;
    const { hop, search } = this, out: Float32Array[] = [];
    if (this.last < 0 && joined.length >= hop) { out.push(joined.slice(0, hop)); this.last = 0; this.next = hop * this.speed; }
    while (this.last >= 0 && Math.max(this.next + search, this.last + hop) + 2 * hop <= joined.length) {
      const from = this.last + hop, at = this.match(from), piece = new Float32Array(hop);
      for (let i = 0; i < hop; i++) { const w = 0.5 - 0.5 * Math.cos((Math.PI * i) / hop); piece[i] = joined[from + i] * (1 - w) + joined[at + i] * w; }
      out.push(piece);
      this.last = at;
      this.next += hop * this.speed;
    }
    const used = Math.max(0, Math.min(this.last, Math.floor(this.next) - search));
    this.buffer = joined.slice(used);
    this.last -= this.last < 0 ? 0 : used;
    this.next -= used;
    return join(out);
  }

  /** Phần đuôi còn giữ lại khi hết câu. */
  flush(): Float32Array<ArrayBuffer> {
    const rest = this.speed === 1 ? new Float32Array(0) : this.buffer.slice(this.last < 0 ? 0 : this.last + this.hop);
    this.buffer = new Float32Array(0);
    this.last = -1;
    this.next = 0;
    return rest;
  }

  /** Vị trí quanh `next` có sóng âm giống phần nối tiếp tự nhiên nhất. */
  private match(from: number): number {
    const { buffer: b, hop, search } = this, center = Math.round(this.next);
    let best = center, top = -Infinity;
    const score = (at: number, step: number) => {
      let dot = 0, energy = 1e-9;
      for (let i = 0; i < hop; i += step) { dot += b[from + i] * b[at + i]; energy += b[at + i] ** 2; }
      return dot / Math.sqrt(energy);
    };
    const scan = (low: number, high: number, stride: number, step: number) => {
      for (let at = Math.max(0, low); at <= high; at += stride) { const s = score(at, step); if (s > top) { top = s; best = at; } }
    };
    // Dò thô rồi dò kỹ quanh chỗ tốt nhất, để điện thoại yếu cũng kịp.
    scan(center - search, center + search, 8, 8);
    top = -Infinity;
    scan(best - 8, Math.min(best + 8, center + search), 1, 4);
    return best;
  }
}

function join(parts: Float32Array[]): Float32Array<ArrayBuffer> {
  const out = new Float32Array(parts.reduce((s, p) => s + p.length, 0));
  let at = 0;
  for (const p of parts) { out.set(p, at); at += p.length; }
  return out;
}
