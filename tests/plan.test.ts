import assert from "node:assert/strict";
import { test } from "node:test";
import { EXAMS, examRefs, grade, makeQuestion, placementRefs, practiceRefs, score, similar, weights, type ExamKind } from "../lib/exam.ts";
import { dueAfter, makePlan, review, type Mistake } from "../lib/plan.ts";
import { toSpeech } from "../lib/spoken-math.ts";

const right = (q: ReturnType<typeof makeQuestion>) => (q.part === 1 ? q.answer : q.part === 2 ? q.claims.map((c) => c.truth) : String(q.answer).replace(".", ","));

test("ba kỳ thi: đủ số câu, không trùng đề, làm đúng hết thì đạt điểm tối đa", () => {
  const size: Record<ExamKind, number[]> = { thpt: [12, 4, 6], hsa: [35, 0, 15], vao10: [0, 0, 12] };
  for (const kind of ["thpt", "hsa", "vao10"] as const) for (let seed = 1; seed <= 150; seed++) {
    const qs = examRefs(kind, seed).map(makeQuestion);
    assert.deepEqual([1, 2, 3].map((p) => qs.filter((q) => q.part === p).length), size[kind]);
    assert.equal(new Set(qs.map((q) => q.statement)).size, qs.length, `${kind} ${seed}`);
    const s = score(kind, qs, qs.map(right));
    assert.equal(s.got, s.of);
    for (const q of qs) {
      if (q.part === 1) assert.equal(new Set(q.options).size, 4, q.key);
      for (const t of [q.statement, q.solution]) { assert.doesNotMatch(t, /NaN|undefined|Infinity|\+ -|--|\+ 0[ $]/, `${q.key}: ${t}`); if (seed < 12) assert.deepEqual(toSpeech(t).unknown, [], t); }
    }
  }
});

test("đáp án lớp 9 thử lại bằng cách khác", () => {
  for (let seed = 1; seed < 300; seed++) {
    const nums = (s: string) => (s.match(/-?\d+/g) ?? []).map(Number);
    const q = makeQuestion({ key: "9-chuyen-dong", seed }), [s] = nums(q.statement);
    if (q.part === 3) assert.ok(Math.abs(s / q.answer - s / (q.answer + 10) - 1) < 1e-9);
    const m = makeQuestion({ key: "9-mua-hang", seed }), [a, b, c, a2, b2, c2] = nums(m.statement);
    if (m.part === 3) assert.ok(Math.abs((c * b2 - c2 * b) / (a * b2 - a2 * b) - m.answer) < 1e-9, m.statement);
    const r = makeQuestion({ key: "9-doanh-thu", seed }), [P, N, , k] = nums(r.statement);
    if (r.part === 3) { const best = Array.from({ length: P + 1 }, (_, x) => [(P - x) * (N + k * x), P - x]).sort((u, v) => v[0] - u[0])[0][1]; assert.equal(best, r.answer, r.statement); }
    const v = makeQuestion({ key: "9-vuot-muc", seed }), [T, p, q2, R] = nums(v.statement).filter((_, i) => i < 4);
    if (v.part === 3) assert.ok(Math.abs(v.answer * (1 + p / 100) + (T - v.answer) * (1 + q2 / 100) - R) < 1e-6, v.statement);
  }
});

test("luyện tập, đầu vào, câu tương tự", () => {
  assert.ok(practiceRefs("vao10", 3, ["Căn thức, rút gọn"]).every((r) => makeQuestion(r).topic === "Căn thức, rút gọn"));
  assert.equal(practiceRefs("thpt", 3, []).length, 5);
  for (const kind of ["thpt", "hsa", "vao10"] as const) {
    const refs = placementRefs(kind, 9);
    assert.ok(refs.length >= 10);
    assert.deepEqual(new Set(refs.map((r) => makeQuestion(r).topic)), new Set(EXAMS[kind].topics));
    assert.ok(Math.abs([...weights(kind).values()].reduce((a, b) => a + b) - 1) < 1e-9);
  }
  const ref = { key: "gtln", seed: 5 }, next = similar(ref);
  assert.equal(next.key, ref.key);
  assert.notEqual(makeQuestion(next).statement, makeQuestion(ref).statement);
  assert.equal(grade(makeQuestion(next), right(makeQuestion(next))).ok, true);
});

test("lộ trình ưu tiên chỗ yếu và nhiều điểm", () => {
  const now = Date.parse("2026-12-24T08:00:00");
  const progress = EXAMS.thpt.topics.map((topic) => ({ topic, right: topic === "Xác suất" ? 0 : 9, total: 10 }));
  const plan = makePlan({ exam: "thpt", target: 8, date: "2027-06-10" }, progress, now);
  assert.equal(plan.weeks[0].topics[0], "Xác suất");
  assert.equal(plan.weeks.length, 12);
  assert.ok(plan.estimate! > 6 && plan.estimate! < 9);
  assert.equal(makePlan({ exam: "thpt", target: 8, date: "2026-01-01" }, [], now).daysLeft, 0);
});

test("sổ lỗi sai: đúng thì giãn ra, sai thì quay về đầu, nhớ chắc thì rời sổ", () => {
  let now = new Date(2026, 11, 24, 21).getTime();
  let m: Mistake | null = { id: "a", topic: null, source: { kind: "bank", key: "gtln", seed: 1 }, addedAt: now, step: 0, due: dueAfter(0, now) };
  assert.equal(new Date(m.due).getDate(), 25);
  assert.equal(review(m, true, now), m);
  const gaps: number[] = [];
  while (m) { now = m.due + 8 * 3_600_000; const next: Mistake | null = review(m, true, now); if (next) gaps.push(Math.round((next.due - m.due) / 86_400_000)); m = next; }
  assert.deepEqual(gaps, [3, 7, 16]);
});
