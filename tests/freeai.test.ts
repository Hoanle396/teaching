import assert from "node:assert/strict";
import { afterEach, test } from "node:test";
import { freeAiReply } from "../lib/freeai.ts";
import { parseQuestions } from "../lib/tutor.ts";

const realFetch = globalThis.fetch;
afterEach(() => { globalThis.fetch = realFetch; });

async function run(sse: string, status = 200) {
  // Cắt từng 7 byte để chữ tiếng Việt và dòng SSE bị xé giữa chừng như trên mạng thật.
  const bytes = new TextEncoder().encode(sse);
  globalThis.fetch = async () => new Response(new ReadableStream({
    start(c) { for (let i = 0; i < bytes.length; i += 7) c.enqueue(bytes.slice(i, i + 7)); c.close(); },
  }), { status });
  const events = [];
  for await (const e of freeAiReply({ system: ["hệ thống"], messages: [{ role: "user", text: "chào" }], signal: new AbortController().signal }, "khóa")) events.push(e);
  return events;
}
const chunk = (content: string | null, finish_reason: string | null = null) => `data: ${JSON.stringify({ model: "m/x:free", choices: [{ delta: { content }, finish_reason }] })}\n\n`;

test("ghép stream và báo mô hình trả lời", async () => {
  assert.deepEqual(await run(`: ping\n\n${chunk("Được ")}${chunk("chứ.")}${chunk(null, "stop")}data: [DONE]\n\n`),
    [{ servedBy: "m/x:free" }, { text: "Được " }, { text: "chứ." }]);
});
test("báo khi câu trả lời bị cắt", async () => {
  assert.deepEqual((await run(chunk("Được", "length"))).at(-1), { error: "Câu trả lời bị dừng giữa chừng (length)." });
  assert.deepEqual((await run(chunk("Được"))).at(-1), { error: "Câu trả lời bị dừng giữa chừng (mất kết nối)." });
});
test("báo khóa sai", async () => assert.deepEqual(await run("", 401), [{ error: "Khóa FreeAI không hợp lệ." }]));

test("tách đề nhiều câu và chuẩn hóa dấu công thức", () => {
  assert.deepEqual(parseQuestions("### Câu 3\nTính \\(x^2\\).\nA. $1$\n\n### Câu 4:\nTìm $$y$$"), [
    { label: "Câu 3", statement: "Tính $x^2$.\nA. $1$", subject: "Toán", form: "" }, { label: "Câu 4", statement: "Tìm $y$", subject: "Toán", form: "" }]);
  const two = [{ label: "Câu 5", statement: "Tính $x$\nA. $1$", subject: "Toán", form: "" }, { label: "Câu 6", statement: "Theo Câu 5, tìm $y$", subject: "Toán", form: "" }];
  for (const [a, b] of [["### Câu 5. ", "### Câu 6. "], ["### Câu 5\n", "### Câu 6\n"], ["**Câu 5:** ", "**Câu 6.** "], ["Câu 5: ", "Câu 6: "]]) {
    assert.deepEqual(parseQuestions(`${a}Tính $x$\nA. $1$\n\n${b}Theo Câu 5, tìm $y$`), two);
  }
  assert.deepEqual(parseQuestions("Tính $x$"), [{ label: "Câu 1", statement: "Tính $x$", subject: "Toán", form: "" }]);
  assert.deepEqual(parseQuestions("### Câu 1\nDẠNG: Vật lí / Dao động\nMột vật...\n### Câu 2\n**DẠNG: Toán / Tích phân**\nTính $x$"), [
    { label: "Câu 1", statement: "Một vật...", subject: "Vật lí", form: "Dao động" }, { label: "Câu 2", statement: "Tính $x$", subject: "Toán", form: "Tích phân" }]);
  assert.deepEqual(parseQuestions("### Câu 1\nDẠNG: Toán / Bất đẳng thức\nBài 1: Cho $a > 0$"), [{ label: "Bài 1", statement: "Cho $a > 0$", subject: "Toán", form: "Bất đẳng thức" }]);
  assert.deepEqual(parseQuestions("KHÔNG CÓ ĐỀ"), []);
});
