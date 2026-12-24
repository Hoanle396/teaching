import { reject } from "../../../lib/access";
import { isGrade } from "../../../lib/grades";
import { askForText, isModel } from "../../../lib/providers";
import { gradePrompt, parseMarking } from "../../../lib/solution";
import { isImage, MAX_STATEMENT } from "../../../lib/tutor";

export async function POST(request: Request) {
  const rejected = reject(request);
  if (rejected) return rejected;
  const { statement, solution, model, image, work, grade } = await request.json().catch(() => ({}));
  if (typeof statement !== "string" || !statement.trim() || statement.length > MAX_STATEMENT || typeof solution !== "string" || solution.length > 8000 || !isModel(model) || !isGrade(grade) || !isImage(image) || !isImage(work)) return Response.json({ error: "Yêu cầu không hợp lệ." }, { status: 400 });
  try {
    const text = `Đề bài:\n${statement}\n\nLời giải mẫu để đối chiếu, có thể còn sai:\n${solution || "Chưa có, hãy tự giải trước khi chấm."}\n\nChấm bài làm trong ảnh thứ hai.`;
    return Response.json(parseMarking(await askForText(model, { system: [gradePrompt(grade)], messages: [{ role: "user", text }], file: image, work, careful: true, signal: request.signal })));
  } catch (error) {
    return Response.json({ error: (error as Error).message }, { status: 502 });
  }
}
