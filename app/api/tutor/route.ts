import { reject } from "../../../lib/access";
import { isGrade } from "../../../lib/grades";
import { ask, isModel } from "../../../lib/providers";
import { isImage, MAX_STATEMENT, tutorSystem, type ProblemFile, type TutorRequest } from "../../../lib/tutor";

function parse(body: unknown): TutorRequest | null {
  const b = body as Partial<TutorRequest> | null;
  const p = b?.problem;
  if (!b || !isModel(b.model) || typeof p?.statement !== "string" || !p.statement.trim() || p.statement.length > MAX_STATEMENT) return null;
  if (typeof p.solution !== "string" || p.solution.length > 8000 || typeof p.verified !== "boolean") return null;
  const badImage = (f?: ProblemFile) => f !== undefined && !isImage(f);
  if (badImage(p.image) || badImage(b.work) || (p.background !== undefined && (typeof p.background !== "string" || p.background.length > 4000))) return null;
  if (p.grade !== undefined && !isGrade(p.grade)) return null;
  if (b.fast !== undefined && typeof b.fast !== "boolean") return null;
  if (b.notes !== undefined && (!Array.isArray(b.notes) || b.notes.length > 20 || !b.notes.every((n) => typeof n === "string" && n.length <= 500))) return null;
  if (!Array.isArray(b.messages) || b.messages.length === 0 || b.messages.length > 200) return null;
  const ok = b.messages.every((m) => (m?.role === "user" || m?.role === "assistant") && typeof m.text === "string" && m.text.trim() && m.text.length <= 8000);
  return ok && b.messages[0].role === "user" && b.messages.at(-1)!.role === "user" ? (b as TutorRequest) : null;
}

export async function POST(request: Request) {
  const rejected = reject(request);
  if (rejected) return rejected;
  const input = parse(await request.json().catch(() => null));
  if (!input) return new Response("Yêu cầu không hợp lệ", { status: 400 });
  const events = ask(input.model, { system: tutorSystem(input.problem, input.notes, input.fast), messages: input.messages, file: input.problem.image, work: input.work, signal: request.signal });

  const encoder = new TextEncoder();
  const body = new ReadableStream<Uint8Array>({
    async start(controller) {
      for await (const event of events) {
        if (request.signal.aborted) return;
        controller.enqueue(encoder.encode(JSON.stringify(event) + "\n"));
      }
      if (!request.signal.aborted) controller.close();
    },
  });
  return new Response(body, { headers: { "Content-Type": "application/x-ndjson; charset=utf-8", "Cache-Control": "no-store" } });
}
