type Segment = { tag: number | null; expect: number; chunks: Float32Array<ArrayBuffer>[]; held: number; got: number; ended: boolean; playing: boolean; firstAt: number; firstLength: number };
type Output = {
  /** Đồng hồ của loa, tính bằng giây. */
  now(): number;
  /** Phát một đoạn tại thời điểm `at`; `tag` có giá trị ở đoạn đầu của mỗi câu. */
  play(pcm: Float32Array<ArrayBuffer>, at: number, tag: number | null): void;
};
const START_GAP = 0.03, SMALL_LEAD = 0.25;

/** Cần gom sẵn bao nhiêu giây để đọc trọn phần còn lại `rest` giây mà không hụt, khi máy chủ tạo `rate` giây tiếng mỗi giây. */
export function leadNeeded(rest: number, rate: number): number {
  if (rest <= 0 || rate >= 1.2) return SMALL_LEAD;
  return Math.min(rest, Math.max(SMALL_LEAD, rest * 1.15 * (1 - rate) + 0.4));
}

/**
 * Xếp lịch phát tiếng theo từng câu. Máy chủ yếu đọc chậm hơn tốc độ nói thì chờ gom đủ rồi mới phát,
 * nên chỗ nghỉ rơi vào giữa hai câu thay vì cắt ngang chữ.
 */
export class Pacer {
  private segments: Segment[] = [];
  private playhead = 0;
  private out: Output;
  private sampleRate: number;
  /** Số giây tiếng nhận được trong mỗi giây thực, học dần qua các câu. */
  rate: number;

  constructor(out: Output, sampleRate: number, rate = 1.5) {
    this.out = out;
    this.sampleRate = sampleRate;
    this.rate = rate;
  }

  get empty() { return this.segments.length === 0; }

  /** Bắt đầu một câu dài chừng `expect` giây; các đoạn nhận sau đó thuộc về câu này. */
  sentence(tag: number | null, expect: number) {
    this.endSentence();
    this.segments.push({ tag, expect, chunks: [], held: 0, got: 0, ended: false, playing: false, firstAt: 0, firstLength: 0 });
  }

  endSentence() {
    const last = this.segments.at(-1);
    if (last && !last.ended) { last.ended = true; this.pump(); }
  }

  push(pcm: Float32Array<ArrayBuffer>) {
    if (!this.segments.length || this.segments.at(-1)!.ended) this.sentence(null, 0);
    const s = this.segments.at(-1)!, length = pcm.length / this.sampleRate, now = this.out.now();
    if (!s.got) { s.firstAt = now; s.firstLength = length; }
    s.chunks.push(pcm);
    s.held += length;
    s.got += length;
    const elapsed = now - s.firstAt;
    if (elapsed > 0.6) this.rate = this.rate * 0.5 + ((s.got - s.firstLength) / elapsed) * 0.5;
    this.pump();
  }

  clear() {
    this.segments = [];
    this.playhead = 0;
  }

  private pump() {
    for (let s = this.segments[0]; s; s = this.segments[0]) {
      const now = this.out.now(), ahead = Math.max(0, this.playhead - now);
      // Đã hụt giữa câu thì máy chủ chậm hơn ta tưởng: tin số vừa đo và gom lại một đợt, thay vì phát từng mẩu.
      if (s.playing && s.chunks.length && ahead === 0) {
        s.playing = false;
        this.rate = Math.min(this.rate, (s.got - s.firstLength) / (now - s.firstAt));
      }
      if (!s.playing && (s.ended || s.held + ahead >= leadNeeded(s.expect - s.got + s.held, this.rate))) s.playing = true;
      if (!s.playing) return;
      for (const pcm of s.chunks.splice(0)) {
        this.playhead = Math.max(this.playhead, this.out.now() + START_GAP);
        this.out.play(pcm, this.playhead, s.tag);
        s.tag = null;
        this.playhead += pcm.length / this.sampleRate;
      }
      s.held = 0;
      if (!s.ended) return;
      this.segments.shift();
    }
  }
}
