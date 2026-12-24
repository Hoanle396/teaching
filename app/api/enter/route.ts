import { cookies } from "next/headers";
import { COOKIE, INSPECTOR_COOKIE, same, ticket } from "../../../lib/access";

const WINDOW_MS = 15 * 60_000;
const MAX_TRIES = 10;
const tries = new Map<string, { count: number; until: number }>();

export async function POST(request: Request) {
  const doors = [[process.env.ACCESS_CODE, COOKIE], [process.env.INSPECTOR_CODE, INSPECTOR_COOKIE]] as const;
  if (!doors.some(([code]) => code) || request.headers.get("sec-fetch-site") !== "same-origin") return new Response(null, { status: 403 });
  const now = Date.now();
  for (const [ip, t] of tries) if (t.until < now) tries.delete(ip);
  // Reverse proxy phía trước cần ghi đè X-Real-IP; thiếu nó thì mọi người dùng chung một bộ đếm.
  const ip = request.headers.get("x-real-ip") ?? "";
  const seen = tries.get(ip) ?? { count: 0, until: now + WINDOW_MS };
  if (seen.count >= MAX_TRIES) return Response.json({ error: "Nhập sai quá nhiều lần. Đợi 15 phút rồi thử lại." }, { status: 429 });
  const { code: given } = (await request.json().catch(() => ({}))) as { code?: unknown };
  const door = typeof given === "string" ? doors.find(([code]) => code && same(given.trim().toLowerCase(), code.toLowerCase())) : undefined;
  if (!door) {
    tries.set(ip, { ...seen, count: seen.count + 1 });
    return Response.json({ error: "Mã chưa đúng. Em kiểm tra lại nhé." }, { status: 401 });
  }
  tries.delete(ip);
  (await cookies()).set(door[1], ticket(door[0]!), { httpOnly: true, secure: true, sameSite: "lax", path: "/", maxAge: 90 * 86400 });
  return Response.json({ ok: true });
}
