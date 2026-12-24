import { reject } from "../../../../lib/access";
import { live } from "../../../../lib/live";
import { store, type SessionData } from "../../../../lib/store";

type Context = { params: Promise<{ id: string }> };
const ID = /^[0-9a-f-]{36}$/;

/** Máy em học lưu buổi của mình; `student` là mã ngẫu nhiên chỉ máy đó biết. */
export async function PUT(request: Request, { params }: Context) {
  const rejected = reject(request);
  if (rejected) return rejected;
  const { id } = await params;
  const text = await request.text();
  if (text.length > 600_000) return Response.json({ error: "Buổi học quá dài để lưu." }, { status: 413 });
  let body: { student?: unknown; name?: unknown; data?: SessionData; ended?: unknown };
  try { body = JSON.parse(text); } catch { return Response.json({ error: "Dữ liệu hỏng." }, { status: 400 }); }
  const d = body.data;
  if (!ID.test(id) || typeof body.student !== "string" || !ID.test(body.student) || typeof body.name !== "string" || !d || typeof d.problem?.statement !== "string" || ![d.chat, d.history, d.board].every(Array.isArray)) {
    return Response.json({ error: "Yêu cầu không hợp lệ." }, { status: 400 });
  }
  if (!store.save(id, body.student, body.name.trim().slice(0, 40) || "Học sinh", d, body.ended === true)) return Response.json({ error: "Không phải buổi học của em." }, { status: 403 });
  live.send(id, "inspector", { type: "update" });
  return Response.json({ ok: true });
}
