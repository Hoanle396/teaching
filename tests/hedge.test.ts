import assert from "node:assert/strict";
import { test } from "node:test";
import { hedge } from "../lib/hedge.ts";
import type { TutorEvent } from "../lib/tutor.ts";

/** Mỗi lần gọi dùng một kịch bản: đợi `wait` ms rồi trả các sự kiện; bị hủy thì dừng. */
function plays(...plan: { wait: number; events: TutorEvent[] }[]) {
  const log = { calls: 0, aborted: [] as number[] };
  const source = async function* (signal: AbortSignal): AsyncGenerator<TutorEvent> {
    const n = log.calls++, { wait, events } = plan[n];
    signal.addEventListener("abort", () => log.aborted.push(n));
    await new Promise<void>((done) => { const t = setTimeout(done, wait); signal.addEventListener("abort", () => { clearTimeout(t); done(); }); });
    if (!signal.aborted) yield* events;
  };
  return { log, source };
}
const all = async (g: AsyncGenerator<TutorEvent>) => { const out: TutorEvent[] = []; for await (const e of g) out.push(e); return out; };
const say = (text: string) => ({ text });

test("nhanh thì chỉ hỏi một lần", async () => {
  const { log, source } = plays({ wait: 1, events: [{ servedBy: "a" }, say("x"), say("y")] });
  assert.deepEqual(await all(hedge(source, new AbortController().signal, 50)), [{ servedBy: "a" }, say("x"), say("y")]);
  assert.equal(log.calls, 1);
});

test("chậm thì hỏi thêm, lấy bên có chữ trước và hủy bên kia", async () => {
  const { log, source } = plays({ wait: 5000, events: [say("muộn")] }, { wait: 5, events: [say("kịp")] });
  assert.deepEqual(await all(hedge(source, new AbortController().signal, 20)), [say("kịp")]);
  assert.ok(log.aborted.includes(0));
});

test("lần đầu hỏng thì thử lại ngay; cả hai hỏng mới báo lỗi", async () => {
  const bad = { wait: 1, events: [{ error: "quá tải" }] };
  assert.deepEqual(await all(hedge(plays(bad, { wait: 1, events: [say("ổn")] }).source, new AbortController().signal, 50)), [say("ổn")]);
  assert.deepEqual(await all(hedge(plays(bad, bad).source, new AbortController().signal, 50)), [{ error: "quá tải" }]);
});

test("em ngắt lời thì hủy hết", async () => {
  const { log, source } = plays({ wait: 5000, events: [] }, { wait: 5000, events: [] }), stop = new AbortController();
  setTimeout(() => stop.abort(), 40);
  assert.deepEqual(await all(hedge(source, stop.signal, 10)), []);
  assert.deepEqual(log.aborted.slice(0, 2).sort(), [0, 1]);
});
