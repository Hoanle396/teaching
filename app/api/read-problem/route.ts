import { reject } from "../../../lib/access";
import { askForText, isModel } from "../../../lib/providers";
import { FILE_TYPES, MAX_FILE_BYTES, parseQuestions, READ_PROMPT, type ProblemFile } from "../../../lib/tutor";

export async function POST(request: Request) {
  const rejected = reject(request);
  if (rejected) return rejected;
  const form = await request.formData().catch(() => null);
  const upload = form?.get("file");
  const model = form?.get("model");
  if (!(upload instanceof File) || !isModel(model)) return Response.json({ error: "Yêu cầu không hợp lệ." }, { status: 400 });
  if (!FILE_TYPES.some((t) => t === upload.type)) return Response.json({ error: "Chỉ nhận ảnh JPG, PNG hoặc WebP." }, { status: 415 });
  if (upload.size > MAX_FILE_BYTES) return Response.json({ error: "Tệp quá lớn, tối đa 10 MB." }, { status: 413 });
  try {
    const file: ProblemFile = { mediaType: upload.type as ProblemFile["mediaType"], data: Buffer.from(await upload.arrayBuffer()).toString("base64") };
    const text = await askForText(model, { system: [READ_PROMPT], messages: [{ role: "user", text: "Chép lại đề trong tệp này." }], file, careful: true, signal: request.signal });
    return Response.json({ questions: parseQuestions(text) });
  } catch (error) {
    return Response.json({ error: (error as Error).message }, { status: 502 });
  }
}
