import { reject } from "../../../lib/access";
import { isGrade } from "../../../lib/grades";
import { askForText, isModel } from "../../../lib/providers";
import { similarPrompt } from "../../../lib/solution";
import { isImage, MAX_STATEMENT, normalizeMath } from "../../../lib/tutor";

export async function POST(request: Request) {
  const rejected = reject(request);
  if (rejected) return rejected;
  const { statement, model, image, grade } = await request.json().catch(() => ({}));
  if (typeof statement !== "string" || !statement.trim() || statement.length > MAX_STATEMENT || !isModel(model) || !isGrade(grade) || !isImage(image)) return Response.json({ error: "Yêu cầu không hợp lệ." }, { status: 400 });
  try {
    const text = await askForText(model, { system: [similarPrompt(grade)], messages: [{ role: "user", text: `Bài em vừa làm:\n${statement}` }], file: image, signal: request.signal });
    return Response.json({ statement: normalizeMath(text).replace(/^[\s*#]*(?:đề bài|bài toán|câu \d+)\s*[*]*\s*[:.]\s*[*]*/iu, "").slice(0, MAX_STATEMENT).trim() });
  } catch (error) {
    return Response.json({ error: (error as Error).message }, { status: 502 });
  }
}
