import { EventEmitter } from "node:events";

/** Tin trao đổi trực tiếp giữa máy em học và màn hình thanh tra. */
export type LiveMessage =
  | { type: "update" }
  | { type: "presence"; inspectors: number }
  | { type: "note"; text: string }
  | { type: "pause"; on: boolean }
  | { type: "listen"; peer: string }
  | { type: "offer" | "answer"; peer: string; sdp: string };
export type Side = "student" | "inspector";

const shared = globalThis as unknown as { teacherLive?: EventEmitter };
const bus = (shared.teacherLive ??= new EventEmitter().setMaxListeners(0));
const channel = (id: string, side: Side) => `${id}:${side}`;

export const live = {
  send: (id: string, to: Side, message: LiveMessage) => bus.emit(channel(id, to), message),
  online: (id: string, side: Side) => bus.listenerCount(channel(id, side)),
  /** Dòng sự kiện SSE cho một phía của buổi học. */
  stream(id: string, side: Side, signal: AbortSignal): Response {
    const encoder = new TextEncoder();
    const announce = () => live.send(id, "student", { type: "presence", inspectors: live.online(id, "inspector") });
    let stop = () => {};
    const body = new ReadableStream<Uint8Array>({
      start(controller) {
        const push = (text: string) => { try { controller.enqueue(encoder.encode(text)); } catch { stop(); } };
        const listener = (message: LiveMessage) => push(`data: ${JSON.stringify(message)}\n\n`);
        const beat = setInterval(() => push(": còn sống\n\n"), 15_000);
        stop = () => {
          stop = () => {};
          clearInterval(beat);
          bus.off(channel(id, side), listener);
          announce();
          try { controller.close(); } catch { /* trình duyệt đã đóng trước */ }
        };
        bus.on(channel(id, side), listener);
        signal.addEventListener("abort", () => stop());
        push(": bắt đầu\n\n");
        announce();
      },
      cancel: () => stop(),
    });
    return new Response(body, { headers: { "Content-Type": "text/event-stream", "Cache-Control": "no-store", "X-Accel-Buffering": "no" } });
  },
};
