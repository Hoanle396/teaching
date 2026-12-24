import { reject } from "../../../lib/access";
import type { CheckResult } from "../../../lib/checks";
import { isGrade } from "../../../lib/grades";
import { mathTool } from "../../../lib/mathtool";
import { askForText, isModel } from "../../../lib/providers";
import { asText, parseSolution, solvePrompt, type Solution } from "../../../lib/solution";
import { isImage, MAX_STATEMENT, type ChatTurn, type ProblemCheck, type ProblemFile } from "../../../lib/tutor";

/** Giải nháp, tính lại các phép quyết định bằng SymPy, và giải lại một lần nếu máy tính ra khác. */
export async function POST(request: Request) {
  const rejected = reject(request);
  if (rejected) return rejected;
  const { statement, model, image, grade } = (await request.json().catch(() => ({}))) as { statement?: unknown; model?: unknown; image?: ProblemFile; grade?: unknown };
  if (typeof statement !== "string" || !statement.trim() || statement.length > MAX_STATEMENT || !isModel(model) || !isGrade(grade) || (image && !isImage(image))) return Response.json({ error: "Yêu cầu không hợp lệ." }, { status: 400 });

  const messages: ChatTurn[] = [{ role: "user", text: statement }];
  try {
    let solution: Solution | null = null;
    let check: ProblemCheck = "none";
    for (let round = 0; round < 2; round++) {
      const reply = await askForText(model, { system: [solvePrompt(grade)], messages, file: image, careful: true, signal: request.signal });
      const parsed = parseSolution(reply), { checks } = parsed;
      solution = parsed.solution;
      const results = checks.length ? await mathTool<CheckResult[]>({ op: "check", checks: checks.map(({ kind, args, claimed }) => ({ kind, args, claimed })) }).catch(() => []) : [];
      const wrong = results.flatMap((r, i) => (r.ok === false ? [`${checks[i].line}\nMáy tính ra: ${r.actual}`] : []));
      check = wrong.length ? "mismatch" : results.some((r) => r.ok) ? "ok" : "none";
      if (check !== "mismatch") break;
      messages.push({ role: "assistant", text: reply }, { role: "user", text: `Máy tính lại thấy khác:\n${wrong.join("\n")}\n\nXem lại lời giải hoặc phép khai, rồi viết lại toàn bộ theo đúng mẫu.` });
    }
    return Response.json({ steps: solution, solution: asText(solution!).slice(0, 8000), check });
  } catch (error) {
    return Response.json({ error: (error as Error).message }, { status: 502 });
  }
}
