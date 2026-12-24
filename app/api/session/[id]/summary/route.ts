import { reject } from "../../../../../lib/access";
import { TOPICS } from "../../../../../lib/exam";
import { live } from "../../../../../lib/live";
import { askForText, isModel } from "../../../../../lib/providers";
import { store } from "../../../../../lib/store";
import { drawnCardNeeded, SUMMARY_PROMPT } from "../../../../../lib/summary";

export async function POST(request: Request, { params }: { params: Promise<{ id: string }> }) {
  const rejected = reject(request);
  if (rejected) return rejected;
  const { id } = await params;
  const { student, model, image } = await request.json().catch(() => ({}));
  const session = store.get(id);
  if (!session || session.student !== student || !isModel(model)) return Response.json({ error: "Yêu cầu không hợp lệ." }, { status: 400 });
  const talk = session.data.chat.map((c) => `${c.role === "user" ? "Em" : "Thầy"}: ${c.text}`).join("\n").slice(-12_000);
  try {
    const text = await askForText(model, { system: [SUMMARY_PROMPT], messages: [{ role: "user", text: `Đề: ${session.data.problem.statement}\n\nBuổi học:\n${talk}` }], file: drawnCardNeeded(image), signal: request.signal });
    const lines = (label: string) => text.normalize("NFC").split("\n").map((l) => l.replace(/^[\s*#-]+/, "")).filter((l) => l.toUpperCase().startsWith(label)).map((l) => l.slice(l.indexOf(":") + 1).replace(/^[*\s]+/, "").trim()).filter((l) => l && !/^không( có)?\.?$/i.test(l));
    const topic = TOPICS.find((t) => lines("CHỦ ĐỀ")[0]?.toLowerCase().includes(t.toLowerCase())) ?? null;
    store.summarize(id, { overview: lines("TÓM TẮT")[0] ?? "", good: lines("NẮM ĐƯỢC").slice(0, 3), stuck: lines("CÒN VƯỚNG").slice(0, 3), topic });
    live.send(id, "inspector", { type: "update" });
    return Response.json({ ok: true });
  } catch (error) {
    return Response.json({ error: (error as Error).message }, { status: 502 });
  }
}
