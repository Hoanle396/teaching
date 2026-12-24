import { Tempo } from "./tempo.ts";

/** Bản gốc của một câu, giữ lại để đổi tốc độ khi câu đó chưa phát. */
type Sentence = { tag: number | null; expect: number; raw: Float32Array<ArrayBuffer>[]; ended: boolean; startAt: number; endAt: number };
type Segment = { source: Sentence; tempo: Tempo; tag: number | null; expect: number; chunks: Float32Array<ArrayBuffer>[]; held: number; got: number; ended: boolean; playing: boolean; firstAt: number; firstLength: number };
type Output = {
  /** Đồng hồ của loa, tính bằng giây. */
  now(): number;
  /** Phát một đoạn tại thời điểm `at`; `tag` có giá trị ở đoạn đầu của mỗi câu. */
  play(pcm: Float32Array<ArrayBuffer>, at: number, tag: number | null): void;
  /** Bỏ mọi đoạn đã xếp lịch từ thời điểm `at` trở đi. */
  drop(at: number): void;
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
  private sentences: Sentence[] = [];
  private speed = 1;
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
    const now = this.out.now(), source: Sentence = { tag, expect, raw: [], ended: false, startAt: Infinity, endAt: 0 };
    this.sentences = [...this.sentences.filter((s) => !s.ended || s.endAt > now), source];
    this.segments.push({ source, tempo: new Tempo(this.speed, this.sampleRate), tag, expect: expect / this.speed, chunks: [], held: 0, got: 0, ended: false, playing: false, firstAt: 0, firstLength: 0 });
  }

  endSentence() {
    const last = this.segments.at(-1);
    if (!last || last.ended) return;
    this.add(last, last.tempo.flush());
    last.ended = last.source.ended = true;
    this.pump();
  }

  push(pcm: Float32Array<ArrayBuffer>) {
    if (!this.segments.length || this.segments.at(-1)!.ended) this.sentence(null, 0);
    const s = this.segments.at(-1)!;
    s.source.raw.push(pcm);
    this.add(s, s.tempo.push(pcm));
    this.pump();
  }

  /** Tốc độ máy chủ tự đo, tính theo tiếng gốc chưa tua nhanh. */
  serverSpeed(value: number) { this.rate = value / this.speed; }

  /** Đổi tốc độ nói: câu đang phát giữ nguyên, các câu chưa phát được xếp lại theo tốc độ mới. */
  setSpeed(speed: number) {
    if (speed === this.speed) return;
    this.rate *= this.speed / speed;
    this.speed = speed;
    const now = this.out.now(), first = this.sentences.findIndex((s) => s.startAt > now + 0.05);
    if (first < 0) return;
    const waiting = this.sentences.splice(first);
    if (waiting[0].startAt < Infinity) this.out.drop(waiting[0].startAt);
    this.playhead = this.sentences.at(-1)?.endAt ?? 0;
    this.segments = [];
    for (const s of waiting) {
      this.sentence(s.tag, s.expect);
      s.raw.forEach((pcm) => this.push(pcm));
      if (s.ended) this.endSentence();
    }
  }

  private add(s: Segment, pcm: Float32Array<ArrayBuffer>) {
    if (!pcm.length) return;
    const length = pcm.length / this.sampleRate, now = this.out.now();
    if (!s.got) { s.firstAt = now; s.firstLength = length; }
    s.chunks.push(pcm);
    s.held += length;
    s.got += length;
    const elapsed = now - s.firstAt;
    if (elapsed > 0.6) this.rate = this.rate * 0.5 + ((s.got - s.firstLength) / elapsed) * 0.5;
  }

  clear() {
    this.segments = [];
    this.sentences = [];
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
        s.source.startAt = Math.min(s.source.startAt, this.playhead);
        this.playhead += pcm.length / this.sampleRate;
        s.source.endAt = this.playhead;
      }
      s.held = 0;
      if (!s.ended) return;
      this.segments.shift();
    }
  }
}
