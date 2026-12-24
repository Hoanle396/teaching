"use client";

import { useEffect, useRef, useState } from "react";
import { toImages, toProblemFile } from "../../lib/problem-file";
import type { ProblemFile } from "../../lib/tutor";

type Stroke = { erase: boolean; points: [number, number][] };
const PEN = 2.6, ERASER = 26;

function draw(context: CanvasRenderingContext2D, strokes: Stroke[]) {
  context.lineCap = context.lineJoin = "round";
  for (const s of strokes) {
    context.globalCompositeOperation = s.erase ? "destination-out" : "source-over";
    context.strokeStyle = "#1e3fb0";
    context.lineWidth = s.erase ? ERASER : PEN;
    context.beginPath();
    s.points.forEach(([x, y], i) => (i ? context.lineTo(x, y) : context.moveTo(x, y)));
    if (s.points.length === 1) context.lineTo(s.points[0][0] + 0.1, s.points[0][1]);
    context.stroke();
  }
  context.globalCompositeOperation = "source-over";
}

/** Vở của em: viết tay hoặc chụp bài làm rồi nộp cho thầy xem từng dòng. */
export function Notebook({ hidden, busy, onSubmit, onClose }: { hidden: boolean; busy: boolean; onSubmit(work: ProblemFile): void; onClose(): void }) {
  const canvas = useRef<HTMLCanvasElement>(null);
  const strokes = useRef<Stroke[]>([]);
  const active = useRef<Stroke | null>(null);
  const [erase, setErase] = useState(false);
  const [count, setCount] = useState(0);
  const [error, setError] = useState("");

  function redraw() {
    const c = canvas.current;
    if (!c || !c.clientWidth) return;
    const ratio = devicePixelRatio || 1;
    c.width = c.clientWidth * ratio;
    c.height = c.clientHeight * ratio;
    const context = c.getContext("2d")!;
    context.scale(ratio, ratio);
    draw(context, strokes.current);
  }
  useEffect(() => {
    const watch = new ResizeObserver(redraw);
    watch.observe(canvas.current!);
    return () => watch.disconnect();
  }, []);

  const at = (e: React.PointerEvent): [number, number] => {
    const box = canvas.current!.getBoundingClientRect();
    return [e.clientX - box.left, e.clientY - box.top];
  };
  function change(next: Stroke[]) { strokes.current = next; setCount(next.length); redraw(); }

  function submitPage() {
    const points = strokes.current.filter((s) => !s.erase).flatMap((s) => s.points);
    const left = Math.max(0, Math.min(...points.map((p) => p[0])) - 24), top = Math.max(0, Math.min(...points.map((p) => p[1])) - 24);
    const right = Math.max(...points.map((p) => p[0])) + 24, bottom = Math.max(...points.map((p) => p[1])) + 24;
    // Tẩy là nét trong suốt nên vẽ mực riêng rồi mới đặt lên nền trắng.
    const ink = document.createElement("canvas"), page = document.createElement("canvas");
    const k = Math.min(2, 1800 / Math.max(right - left, bottom - top));
    for (const c of [ink, page]) { c.width = Math.ceil((right - left) * k); c.height = Math.ceil((bottom - top) * k); }
    const context = ink.getContext("2d")!;
    context.scale(k, k);
    context.translate(-left, -top);
    draw(context, strokes.current);
    const white = page.getContext("2d")!;
    white.fillStyle = "#fff";
    white.fillRect(0, 0, page.width, page.height);
    white.drawImage(ink, 0, 0);
    onSubmit({ mediaType: "image/png", data: page.toDataURL("image/png").split(",")[1] });
  }

  async function submitPhoto(file: File) {
    setError("");
    try {
      const pages = await toImages(file);
      if (pages.length > 1) throw new Error("Em gửi từng trang bài làm một nhé.");
      onSubmit(await toProblemFile(pages[0]));
    } catch (e) { setError((e as Error).message); }
  }

  const written = count > 0 && strokes.current.some((s) => !s.erase);
  return (
    <section className="notebook" hidden={hidden} aria-label="Vở của em">
      <div className="tools">
        <strong>Vở của em</strong>
        <button aria-pressed={!erase} onClick={() => setErase(false)}>Bút</button>
        <button aria-pressed={erase} onClick={() => setErase(true)}>Tẩy</button>
        <button disabled={!count} onClick={() => change(strokes.current.slice(0, -1))}>Hoàn tác</button>
        <button disabled={!count} onClick={() => { if (confirm("Xóa hết trang vở này?")) change([]); }}>Xóa hết</button>
        <button className="shut" onClick={onClose} aria-label="Đóng vở">✕</button>
      </div>
      <canvas ref={canvas}
        onPointerDown={(e) => { if (e.button) return; e.currentTarget.setPointerCapture(e.pointerId); active.current = { erase, points: [at(e)] }; strokes.current.push(active.current); redraw(); }}
        onPointerMove={(e) => {
          if (!active.current) return;
          active.current.points.push(at(e));
          const context = canvas.current!.getContext("2d")!;
          draw(context, [{ erase: active.current.erase, points: active.current.points.slice(-2) }]);
        }}
        onPointerUp={() => { active.current = null; setCount(strokes.current.length); }} onPointerCancel={() => { active.current = null; setCount(strokes.current.length); }} />
      {error && <p className="alert" role="alert">{error}</p>}
      <div className="hand-in">
        <button className="solid" disabled={!written || busy} onClick={submitPage}>Nộp cho thầy</button>
        <label className="file">Chụp bài làm<input type="file" accept="image/*" disabled={busy} onChange={(e) => { const f = e.target.files?.[0]; e.target.value = ""; if (f) void submitPhoto(f); }} /></label>
      </div>
    </section>
  );
}
