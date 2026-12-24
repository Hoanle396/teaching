import { INSPECTOR_COOKIE, isInspector, readCookie, reject } from "../../../lib/access";
import { makeReport, weekStart } from "../../../lib/report";
import { store } from "../../../lib/store";

/** Em mở báo cáo của chính mình bằng mã riêng; thanh tra mở bằng tên gọi tắt. */
export async function GET(request: Request) {
  const rejected = reject(request);
  if (rejected) return rejected;
  const q = new URL(request.url).searchParams, own = q.get("student"), ref = q.get("ref"), back = Number(q.get("back") ?? 0);
  if (!Number.isInteger(back) || back < 0 || back > 52) return Response.json({ error: "Yêu cầu không hợp lệ." }, { status: 400 });
  if (ref && !isInspector(readCookie(request, INSPECTOR_COOKIE))) return Response.json({ error: "Cần mã thanh tra." }, { status: 401 });
  const id = own && /^[0-9a-f-]{36}$/.test(own) ? own : ref ? store.byRef(ref) : null;
  if (!id) return Response.json({ error: "Không tìm thấy học sinh này." }, { status: 404 });
  const now = Date.now(), monday = new Date(weekStart(now));
  monday.setDate(monday.getDate() - 7 * back);
  return Response.json(makeReport(store.student(id), store.recent(id, Infinity), monday.getTime(), now));
}
