import { reject } from "../../../lib/access";

async function temporaryKey(apiKey: string, options: Record<string, unknown>): Promise<string> {
  const res = await fetch("https://api.soniox.com/v1/auth/temporary-api-key", {
    method: "POST",
    headers: { Authorization: `Bearer ${apiKey}`, "Content-Type": "application/json" },
    body: JSON.stringify(options),
  });
  if (!res.ok) throw new Error(`Soniox từ chối tạo khóa tạm (${res.status}). Kiểm tra khóa và quyền của khóa.`);
  return (await res.json()).api_key;
}

/** Trình duyệt nối thẳng tới Soniox bằng khóa tạm; khóa gốc không rời máy chủ. */
export async function POST(request: Request) {
  const rejected = reject(request);
  if (rejected) return rejected;
  const apiKey = process.env.SONIOX_API_KEY;
  if (!apiKey) return Response.json({ error: "Chưa có SONIOX_API_KEY trong .env." }, { status: 503 });
  try {
    const [stt, tts] = await Promise.all([
      temporaryKey(apiKey, { usage_type: "transcribe_websocket", expires_in_seconds: 60, single_use: true, max_session_duration_seconds: 3600 }),
      temporaryKey(apiKey, { usage_type: "tts_rt", expires_in_seconds: 3600, max_session_duration_seconds: 180 }),
    ]);
    return Response.json({ stt, tts, voice: process.env.SONIOX_VOICE || "Adrian" }, { headers: { "Cache-Control": "no-store" } });
  } catch (error) {
    return Response.json({ error: error instanceof Error ? error.message : "Không kết nối được tới Soniox." }, { status: 502 });
  }
}
