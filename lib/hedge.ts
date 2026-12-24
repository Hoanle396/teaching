import type { TutorEvent } from "./tutor.ts";

type Source = (signal: AbortSignal) => AsyncGenerator<TutorEvent>;
type Start = { events: TutorEvent[]; rest: AsyncGenerator<TutorEvent>; stop: AbortController; good: boolean };

/** Chạy tới chữ đầu tiên (hoặc tới khi hỏng), giữ lại các sự kiện đã nhận. */
async function untilText(source: Source, stop: AbortController): Promise<Start> {
  const rest = source(stop.signal), events: TutorEvent[] = [];
  for (;;) {
    const { value, done } = await rest.next();
    if (done) return { events, rest, stop, good: false };
    events.push(value);
    if ("text" in value) return { events, rest, stop, good: true };
    if ("error" in value) return { events, rest, stop, good: false };
  }
}

/** Dịch vụ miễn phí lúc nhanh lúc rất chậm: quá `patience` mà chưa có chữ thì hỏi thêm một lần, ai trả lời trước thì dùng. */
export async function* hedge(source: Source, signal: AbortSignal, patience: number): AsyncGenerator<TutorEvent> {
  const stops: AbortController[] = [];
  const launch = () => {
    const stop = new AbortController();
    stops.push(stop);
    return untilText(source, stop);
  };
  const stopAll = () => stops.forEach((s) => s.abort());
  signal.addEventListener("abort", stopAll, { once: true });
  let timer: ReturnType<typeof setTimeout> | undefined;
  try {
    const first = launch();
    const early = await Promise.race([first, new Promise<null>((resolve) => { timer = setTimeout(() => resolve(null), patience); })]);
    let winner = early;
    if (!winner?.good && !signal.aborted) {
      const second = launch();
      // Chỉ báo lỗi khi cả hai cùng hỏng.
      winner = await Promise.any([first, second].map((p) => p.then((s) => (s.good ? s : Promise.reject(s))))).catch(() => first);
    }
    if (!winner || signal.aborted) return;
    for (const s of stops) if (s !== winner.stop) s.abort();
    yield* winner.events;
    if (winner.good) yield* winner.rest;
  } finally {
    clearTimeout(timer);
    signal.removeEventListener("abort", stopAll);
    stopAll();
  }
}
