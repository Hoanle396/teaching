import { claudeReply } from "./claude.ts";
import { freeAiReply } from "./freeai.ts";
import { hedge } from "./hedge.ts";
import { MODELS, type ChatTurn, type ModelId, type ProblemFile, type TutorEvent } from "./tutor.ts";

export type AskOptions = {
  system: string[];
  messages: ChatTurn[];
  /** Đính vào tin nhắn đầu tiên. */
  file?: ProblemFile;
  /** Đính vào tin nhắn cuối: bài làm em vừa nộp. */
  work?: ProblemFile;
  /** Ưu tiên đúng hơn nhanh: dùng khi giải nháp và chép đề. */
  careful?: boolean;
  signal: AbortSignal;
};

/** Các ảnh đi kèm tin nhắn thứ i. */
export const imagesFor = ({ file, work, messages }: AskOptions, i: number) => [i === 0 && file, i === messages.length - 1 && work].filter((f) => !!f);

/** FreeAI thường có chữ đầu sau 2 đến 5 giây, nhưng đôi khi hơn 40 giây. */
const HEDGE_AFTER_MS = 5000;

export const isModel = (id: unknown): id is ModelId => MODELS.some((m) => m.id === id);

export function ask(model: ModelId, options: AskOptions): AsyncGenerator<TutorEvent> {
  return MODELS.find((m) => m.id === model)!.provider === "claude" ? claudeReply(model, options)
    // Giải nháp và chép đề vốn nghĩ lâu nên không hỏi đôi.
    : options.careful ? freeAiReply(options) : hedge((signal) => freeAiReply({ ...options, signal }), options.signal, HEDGE_AFTER_MS);
}

export async function askForText(model: ModelId, options: AskOptions): Promise<string> {
  let text = "";
  for await (const event of ask(model, options)) {
    if ("error" in event) throw new Error(event.error);
    if ("text" in event) text += event.text;
  }
  if (!text.trim()) throw new Error("AI không trả lời. Thử lại một lần nữa.");
  return text.trim();
}
