import assert from "node:assert/strict";
import { mkdtempSync } from "node:fs";
import { tmpdir } from "node:os";
import path from "node:path";
import { test } from "node:test";

process.env.DATA_DIR = mkdtempSync(path.join(tmpdir(), "teacher-"));
const { store, progressOf } = await import("../lib/store.ts");
const { makeReport, weekStart } = await import("../lib/report.ts");
const A = "11111111-1111-4111-8111-111111111111", B = "22222222-2222-4222-8222-222222222222", S = "33333333-3333-4333-8333-333333333333";
const DAY = 86_400_000;

test("sổ lỗi sai nối với kết quả làm bài", () => {
  const now = new Date(2026, 11, 23, 20).getTime();
  store.addAttempts(A, [{ topic: "Xác suất", ok: false, key: "co-dieu-kien", seed: 5 }, { topic: "Tiệm cận", ok: true, key: "tiem-can", seed: 6 }], now);
  assert.equal(store.student(A).mistakes.length, 1);
  store.addAttempts(A, [{ topic: "Xác suất", ok: true, key: "co-dieu-kien", seed: 9 }], now + DAY);
  assert.equal(store.student(A).mistakes[0].step, 1);
  store.addAttempts(A, [{ topic: "Xác suất", ok: false, key: "co-dieu-kien", seed: 12 }], now + 2 * DAY);
  const [m] = store.student(A).mistakes;
  assert.deepEqual([m.step, m.source], [0, { kind: "bank", key: "co-dieu-kien", seed: 12 }]);
  assert.deepEqual(progressOf(store.student(A).attempts).find((t) => t.topic === "Xác suất"), { topic: "Xác suất", right: 1, total: 3 });
});

test("em khác không ghi đè được buổi học", () => {
  const data = { chat: [], history: [], board: [], phase: "off", paused: false, problem: { statement: "x", solution: "", verified: false } };
  assert.equal(store.save(S, A, "Minh", data, false), true);
  assert.equal(store.save(S, B, "Kẻ khác", data, false), false);
  assert.equal(store.byRef(store.ref(A)), A);
  assert.equal(store.byRef("khong-co"), null);
  assert.throws(() => store.student("../../.env"));
});

test("báo cáo tuần", () => {
  const monday = weekStart(new Date(2026, 11, 24, 9).getTime());
  assert.equal(new Date(monday).getDate(), 21);
  store.saveProfile(A, "Minh", { exam: "thpt", target: 8, date: "2027-06-10" });
  const r = makeReport(store.student(A), [], monday, new Date(2026, 11, 26).getTime());
  assert.deepEqual([r.name, r.answered, r.right, r.days, r.notebook], ["Minh", 4, 2, 3, { waiting: 1, added: 1 }]);
  assert.equal(r.weak[0].topic, "Xác suất");
  assert.equal(r.goal?.target, 8);
  assert.equal(makeReport(store.student(A), [], monday - 7 * DAY, monday).answered, 0);
});
