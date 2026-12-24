import { COOKIE, hasAccess, INSPECTOR_COOKIE, isInspector, readCookie } from "../../../lib/access";

/**
 * voice-server gọi vào đây với cookie của người vừa nối. Cookie là SameSite=Lax nên trang web lạ mở WebSocket
 * tới lớp học không kèm được cookie, và bị từ chối như người chưa nhập mã.
 */
export function GET(request: Request) {
  const inspector = isInspector(readCookie(request, INSPECTOR_COOKIE));
  if (!inspector && !hasAccess(readCookie(request, COOKIE))) return new Response(null, { status: 401 });
  return new Response(null, { status: 204, headers: { "X-Teacher-Role": inspector ? "inspector" : "student" } });
}
