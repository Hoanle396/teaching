import { INSPECTOR_COOKIE, isInspector, readCookie, reject } from "../../../../../lib/access";
import { live, type LiveMessage } from "../../../../../lib/live";
import { store } from "../../../../../lib/store";

type Context = { params: Promise<{ id: string }> };

/** Phía thanh tra cần quyền thanh tra; phía em học cần đúng mã của buổi học. */
function side(request: Request, id: string) {
  const student = new URL(request.url).searchParams.get("student");
  if (student) return store.get(id)?.student === student ? "student" : null;
  return isInspector(readCookie(request, INSPECTOR_COOKIE)) ? "inspector" : null;
}

export async function GET(request: Request, { params }: Context) {
  const rejected = reject(request);
  if (rejected) return rejected;
  const { id } = await params;
  const who = side(request, id);
  return who ? live.stream(id, who, request.signal) : Response.json({ error: "Không có quyền." }, { status: 403 });
}

export async function POST(request: Request, { params }: Context) {
  const rejected = reject(request);
  if (rejected) return rejected;
  const { id } = await params;
  const who = side(request, id);
  if (!who) return Response.json({ error: "Không có quyền." }, { status: 403 });
  const m = (await request.json().catch(() => null)) as LiveMessage | null;
  const allowed = who === "inspector" ? ["note", "pause", "listen", "answer"] : ["offer"];
  if (!m || !allowed.includes(m.type) || JSON.stringify(m).length > 40_000 || (m.type === "note" && (typeof m.text !== "string" || !m.text.trim() || m.text.length > 500))) return Response.json({ error: "Yêu cầu không hợp lệ." }, { status: 400 });
  const to = who === "inspector" ? "student" : "inspector";
  if (!live.online(id, to)) return Response.json({ error: "Em học sinh đã rời buổi học." }, { status: 409 });
  live.send(id, to, m);
  return Response.json({ ok: true });
}
