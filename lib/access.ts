import { createHash, createHmac, timingSafeEqual } from "node:crypto";

export const COOKIE = "teacher_access";
const isLocal = process.env.NODE_ENV !== "production";

/** Vé vào lớp suy ra từ mã, nên đổi mã là mọi vé cũ hết hiệu lực. */
export const ticket = (code: string) => createHmac("sha256", code).update("teacher-access-v1").digest("hex");

export function same(a: string, b: string): boolean {
  const digest = (s: string) => createHash("sha256").update(s).digest();
  return timingSafeEqual(digest(a), digest(b));
}

export function hasAccess(cookie: string | undefined): boolean {
  if (isLocal) return true;
  const code = process.env.ACCESS_CODE;
  return Boolean(code && cookie && same(cookie, ticket(code)));
}

export const INSPECTOR_COOKIE = "teacher_inspector";
/** Thanh tra có mã riêng: em học biết mã vào lớp nhưng không xem được buổi của bạn khác. */
export function isInspector(cookie: string | undefined): boolean {
  if (isLocal) return true;
  const code = process.env.INSPECTOR_CODE;
  return Boolean(code && cookie && same(cookie, ticket(code)));
}
export const readCookie = (request: Request, name: string) => request.headers.get("cookie")?.match(new RegExp(`(?:^|;\\s*)${name}=([^;]+)`))?.[1];

/** Chặn trước mọi API tốn khóa AI: chỉ trang này gọi được, và phải có mã vào lớp khi chạy trên mạng. */
export function reject(request: Request): Response | null {
  if (request.headers.get("sec-fetch-site") !== "same-origin") return Response.json({ error: "Yêu cầu không hợp lệ." }, { status: 403 });
  return hasAccess(readCookie(request, COOKIE)) || isInspector(readCookie(request, INSPECTOR_COOKIE)) ? null : Response.json({ error: "Hết phiên học. Tải lại trang rồi nhập mã vào lớp." }, { status: 401 });
}

export function rejectUnlessInspector(request: Request): Response | null {
  if (request.headers.get("sec-fetch-site") !== "same-origin") return Response.json({ error: "Yêu cầu không hợp lệ." }, { status: 403 });
  return isInspector(readCookie(request, INSPECTOR_COOKIE)) ? null : Response.json({ error: "Cần mã thanh tra." }, { status: 401 });
}
