import assert from "node:assert/strict";
import { test } from "node:test";
import { Pacer } from "../lib/pacer.ts";
import { Tempo } from "../lib/tempo.ts";

const RATE = 1000;
/** Máy chủ tạo lần lượt các câu ở tốc độ `speed`; trả về các chỗ nghỉ giữa những đoạn đã phát. */
function simulate(sentences: number[], speed: number, guess = 1.05, known = 1.5) {
  let clock = 0;
  const played: { at: number; end: number; tag: number | null }[] = [];
  const pacer = new Pacer({ now: () => clock, play: (pcm, at, tag) => { assert.ok(at >= clock, "không xếp lịch vào quá khứ"); played.push({ at, end: at + pcm.length / RATE, tag }); }, drop() {} }, RATE, known);
  sentences.forEach((length, i) => {
    pacer.sentence(i + 1, length * guess);
    for (let left = length; left > 1e-9; left -= 0.3) { const d = Math.min(0.3, left); clock += d / speed; pacer.push(new Float32Array(Math.round(d * RATE))); }
    pacer.endSentence();
  });
  const starts = new Set(played.filter((p) => p.tag !== null).map((p) => p.at));
  const inside = played.slice(1).filter((p, i) => p.at - played[i].end > 0.005 && !starts.has(p.at)).length;
  return { inside, first: played[0].at, tags: played.flatMap((p) => p.tag ?? []), total: played.reduce((s, p) => s + p.end - p.at, 0), empty: pacer.empty };
}

test("máy đủ nhanh thì phát gần như ngay và liền mạch", () => {
  const r = simulate([3, 4, 2], 3);
  assert.equal(r.inside, 0);
  assert.ok(r.first < 0.4, String(r.first));
  assert.deepEqual(r.tags, [1, 2, 3]);
  assert.ok(Math.abs(r.total - 9) < 0.01 && r.empty);
});

test("máy chậm hơn tốc độ nói: không đứt giữa câu, chỉ nghỉ giữa hai câu", () => {
  // 0,77 là tốc độ đo được trên máy chủ thật của lớp học.
  for (const speed of [0.77, 0.9, 1.0, 1.1]) for (const guess of [0.9, 1.1, 1.3]) {
    const r = simulate([3.4, 3.5, 5, 2], speed, guess, speed);
    assert.equal(r.inside, 0, `tốc độ ${speed}, đoán ${guess}`);
    assert.deepEqual(r.tags, [1, 2, 3, 4]);
    assert.ok(r.first < 3.4 / speed, "phải bắt đầu trước khi cả câu tạo xong");
  }
});

test("chưa biết máy chậm thì câu đầu có thể hụt một lần, các câu sau thì không", () => {
  assert.ok(simulate([4, 4, 4, 4], 0.7, 1.05, 1.5).inside <= 1);
});

test("ngắt lời thì bỏ hết, và luồng không chia câu vẫn phát được", () => {
  let n = 0;
  const p = new Pacer({ now: () => 0, play: () => { n++; }, drop() {} }, RATE);
  p.sentence(1, 10);
  p.push(new Float32Array(100));
  p.clear();
  assert.ok(p.empty);
  assert.equal(n, 0);
  p.push(new Float32Array(300));
  assert.equal(n, 1);
});

test("nói nhanh: ngắn đi đúng tỉ lệ, giữ cao độ, không có tiếng lách tách", () => {
  const rate = 48000, hz = 140, wave = Float32Array.from({ length: rate * 3 }, (_, i) => 0.5 * Math.sin((2 * Math.PI * hz * i) / rate) + 0.2 * Math.sin((4 * Math.PI * hz * i) / rate));
  for (const speed of [1, 1.25, 1.5]) {
    const t = new Tempo(speed, rate), out: number[] = [];
    for (let i = 0; i < wave.length; i += 15360) out.push(...t.push(wave.slice(i, i + 15360)));
    out.push(...t.flush());
    assert.ok(Math.abs(out.length / wave.length - 1 / speed) < 0.02, `${speed}: ${out.length / wave.length}`);
    let up = 0, jump = 0;
    for (let i = 1; i < out.length; i++) { if (out[i - 1] < 0 && out[i] >= 0) up++; jump = Math.max(jump, Math.abs(out[i] - out[i - 1])); }
    assert.ok(Math.abs(up / (out.length / rate) - hz) < 3, `cao độ ${up / (out.length / rate)}`);
    assert.ok(jump < 0.03, `bước nhảy ${jump}`);
  }
});

test("đổi tốc độ khi thầy đang nói: câu đang phát giữ nguyên, các câu sau nhanh lên ngay", () => {
  let clock = 0, played: { at: number; end: number; tag: number | null }[] = [];
  const p = new Pacer({ now: () => clock, play: (pcm, at, tag) => { played.push({ at, end: at + pcm.length / RATE, tag }); }, drop: (from) => { played = played.filter((x) => x.at < from); } }, RATE);
  for (const tag of [1, 2, 3]) { p.sentence(tag, 4); p.push(new Float32Array(4000)); p.endSentence(); }
  clock = 1;
  p.setSpeed(1.5);
  const starts = played.filter((x) => x.tag !== null);
  assert.deepEqual(starts.map((x) => x.tag), [1, 2, 3]);
  assert.ok(Math.abs(starts[1].at - 4.03) < 0.01);
  assert.ok(Math.abs(played.at(-1)!.end - (4.03 + 8 / 1.5)) < 0.15, String(played.at(-1)!.end));
  assert.ok(p.empty);
});
