import Anthropic from "@anthropic-ai/sdk";
import { imagesFor, type AskOptions } from "./providers.ts";
import type { ModelId, TutorEvent } from "./tutor.ts";

function explain(error: unknown): string {
  if (error instanceof Anthropic.AuthenticationError) return "Khóa Claude không hợp lệ.";
  if (error instanceof Anthropic.RateLimitError) return "Claude đang giới hạn lượt gọi, thử lại sau ít phút.";
  if (error instanceof Anthropic.APIConnectionError) return "Không kết nối được tới Claude.";
  if (error instanceof Anthropic.APIError) return `Claude báo lỗi ${error.status}: ${error.message}`;
  return "Chưa gọi được Claude. Kiểm tra ANTHROPIC_API_KEY trong .env.";
}

export async function* claudeReply(model: ModelId, options: AskOptions): AsyncGenerator<TutorEvent> {
  const { system, messages, careful, signal } = options;
  try {
    // Gọi thẳng API: shell chạy trong Claude Code có thể đặt ANTHROPIC_BASE_URL sang proxy riêng, làm sai số đo.
    const client = new Anthropic({ baseURL: "https://api.anthropic.com" });
    const stream = client.beta.messages.stream({
      model,
      max_tokens: careful ? 32000 : 4000,
      output_config: { effort: careful ? "high" : "low" },
      // Haiku không có mô hình thay thế phía máy chủ khi bộ lọc an toàn từ chối nhầm.
      ...(model === "claude-haiku-5-5" ? {} : { betas: ["server-side-fallback-2026-07-01"], fallbacks: "default" as const }),
      cache_control: { type: "ephemeral" },
      system: system.map((text) => ({ type: "text" as const, text })),
      messages: messages.map((m, i) => ({
        role: m.role,
        content: [
          ...imagesFor(options, i).map((f) => ({ type: "image" as const, source: { type: "base64" as const, media_type: f.mediaType, data: f.data } })),
          { type: "text" as const, text: m.text },
        ],
      })),
    }, { signal });
    for await (const event of stream) {
      if (event.type === "content_block_delta" && event.delta.type === "text_delta") yield { text: event.delta.text };
    }
    const { stop_reason } = await stream.finalMessage();
    if (stop_reason !== "end_turn") yield { error: `Câu trả lời bị dừng giữa chừng (${stop_reason}).` };
  } catch (error) {
    yield { error: explain(error) };
  }
}
