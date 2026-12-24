import assert from "node:assert/strict";
import { test } from "node:test";
import { Pacer } from "../lib/pacer.ts";

const RATE = 1000;
/** Máy chủ tạo lần lượt các câu ở tốc độ `speed`; trả về các chỗ nghỉ giữa những đoạn đã phát. */
function simulate(sentences: number[], speed: number, guess = 1.05, known = 1.5) {
  let clock = 0;
  const played: { at: number; end: number; tag: number | null }[] = [];
  const pacer = new Pacer({ now: () => clock, play: (pcm, at, tag) => { assert.ok(at >= clock, "không xếp lịch vào quá khứ"); played.push({ at, end: at + pcm.length / RATE, tag }); } }, RATE, known);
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
  const p = new Pacer({ now: () => 0, play: () => { n++; } }, RATE);
  p.sentence(1, 10);
  p.push(new Float32Array(100));
  p.clear();
  assert.ok(p.empty);
  assert.equal(n, 0);
  p.push(new Float32Array(300));
  assert.equal(n, 1);
});
