import { imagesFor, type AskOptions } from "./providers.ts";
import type { TutorEvent } from "./tutor.ts";

type Chunk = { model?: string; choices?: { delta?: { content?: string | null }; finish_reason?: string | null }[]; error?: { message?: string } };

/** FreeAI theo chuẩn OpenAI Chat Completions. Mô hình thật sự trả lời có thể đổi theo từng lượt nên được báo lại. */
export async function* freeAiReply(options: AskOptions, apiKey = process.env.FREEAI_API_KEY): AsyncGenerator<TutorEvent> {
  const { system, messages, file, work, careful, signal } = options;
  if (!apiKey) return yield { error: "Chưa có FREEAI_API_KEY trong .env." };
  try {
    const res = await fetch("https://www.freeai.com/api/v1/chat/completions", {
      method: "POST", signal,
      headers: { Authorization: `Bearer ${apiKey}`, "Content-Type": "application/json" },
      body: JSON.stringify({
        // Đo ngày 24/12/2026: auto/chat kèm ảnh trả lời đúng sau 2-5 giây; không kèm ảnh thì nó chọn mô hình giảng sai toán,
        // nên khi thiếu ảnh dùng glyph-cluster, giảng tốt nhưng mất hơn 20 giây.
        ...(file || work ? { model: "auto/chat:free" } : careful ? { model: "auto/reasoning:free" } : { model: "cheaperinference/glyph-cluster", reasoning: { enabled: false } }),
        stream: true,
        messages: [
          { role: "system", content: system.join("\n\n") },
          ...messages.map((m, i) => {
            const images = imagesFor(options, i).map((f) => ({ type: "image_url", image_url: { url: `data:${f.mediaType};base64,${f.data}` } }));
            return { role: m.role, content: images.length ? [{ type: "text", text: m.text }, ...images] : m.text };
          }),
        ],
      }),
    });
    if (!res.ok || !res.body) {
      return yield { error: res.status === 401 ? "Khóa FreeAI không hợp lệ." : `FreeAI báo lỗi ${res.status}. Mô hình miễn phí có thể đang quá tải.` };
    }
    const decoder = new TextDecoder();
    let rest = "";
    let servedBy = "";
    let finish = "";
    for await (const bytes of res.body) {
      const lines = (rest + decoder.decode(bytes, { stream: true })).split(/\r?\n/);
      rest = lines.pop()!;
      for (const line of lines) {
        const data = line.startsWith("data:") ? line.slice(5).trim() : "";
        if (!data || data === "[DONE]") continue;
        const chunk = JSON.parse(data) as Chunk;
        if (chunk.error) return yield { error: `FreeAI: ${chunk.error.message ?? "lỗi không rõ"}` };
        if (chunk.model && chunk.model !== servedBy) yield { servedBy: (servedBy = chunk.model) };
        const choice = chunk.choices?.[0];
        if (choice?.delta?.content) yield { text: choice.delta.content };
        finish = choice?.finish_reason || finish;
      }
    }
    if (finish !== "stop") yield { error: `Câu trả lời bị dừng giữa chừng (${finish || "mất kết nối"}).` };
  } catch (error) {
    if (!signal.aborted) yield { error: error instanceof SyntaxError ? "FreeAI trả về dữ liệu không đọc được." : "Không kết nối được tới FreeAI." };
  }
}
