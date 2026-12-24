"use client";

import { useEffect, useMemo, useRef, useState } from "react";
import type { BoardItem, Solid, Vec } from "../../lib/board";
import { parseFunction } from "../../lib/expr";
import { MathText } from "./math";

const W = 460, H = 300, PAD = 26;
const CHALKS = ["var(--yellow)", "var(--blue)", "var(--pink)"];

function niceStep(span: number) {
  const raw = span / 7, unit = 10 ** Math.floor(Math.log10(raw));
  return unit * ([1, 2, 5, 10].find((n) => n * unit >= raw) ?? 10);
}
const ticks = (a: number, b: number) => {
  const step = niceStep(b - a), out: number[] = [];
  for (let v = Math.ceil(a / step) * step; v <= b + 1e-9; v += step) if (Math.abs(v) > step / 1e6) out.push(Math.round(v / step) * step);
  return out;
};
const label = (n: number) => String(Math.round(n * 1000) / 1000).replace(".", ",").replace("-", "−");

export function Graph({ item }: { item: Extract<BoardItem, { kind: "graph" }> }) {
  const { curves, from, to, shade, points } = item;
  const plot = useMemo(() => {
    const fns = curves.map((c) => parseFunction(c));
    const N = 320, xs = Array.from({ length: N + 1 }, (_, i) => from + ((to - from) * i) / N);
    const ys = fns.map((f) => xs.map((x) => f.value({ x })));
    // Hàm có tiệm cận đứng cho giá trị rất lớn; bỏ 4% ngoài cùng để hình không bị bẹp.
    const finite = ys.flat().filter(Number.isFinite).sort((a, b) => a - b);
    const cut = Math.floor(finite.length * 0.04);
    const wild = finite.length && finite.at(-1)! - finite[0] > 6 * (finite[finite.length - 1 - cut] - finite[cut] || 1);
    const kept = wild ? finite.slice(cut, finite.length - cut) : finite;
    let low = Math.min(0, kept[0] ?? -1, ...points.map((p) => p[1])), high = Math.max(0, kept.at(-1) ?? 1, ...points.map((p) => p[1]));
    if (wild) { low = Math.max(low, -12); high = Math.min(high, 12); }
    const margin = (high - low || 2) * 0.12;
    low -= margin; high += margin;
    const X = (x: number) => PAD + ((x - from) / (to - from)) * (W - 2 * PAD);
    const Y = (y: number) => H - 12 - ((y - low) / (high - low)) * (H - 24);
    const paths = ys.map((row) => {
      let d = "", pen = false;
      row.forEach((y, i) => {
        const inside = Number.isFinite(y) && y > low - (high - low) && y < high + (high - low);
        const jump = pen && Math.abs(y - row[i - 1]) > (high - low) * 0.9;
        if (!inside || jump) { pen = false; if (!inside) return; }
        d += `${pen ? "L" : "M"}${X(xs[i]).toFixed(1)} ${Y(y).toFixed(1)}`;
        pen = true;
      });
      return d;
    });
    let area = "";
    if (shade) {
      const inside = Array.from({ length: 81 }, (_, i) => shade[0] + ((shade[1] - shade[0]) * i) / 80);
      const clamp = (y: number) => Math.max(low, Math.min(high, Number.isFinite(y) ? y : 0));
      const top = inside.map((x) => `${X(x).toFixed(1)} ${Y(clamp(fns[0].value({ x }))).toFixed(1)}`);
      const bottom = inside.map((x) => `${X(x).toFixed(1)} ${Y(clamp(fns[1]?.value({ x }) ?? 0)).toFixed(1)}`).reverse();
      area = `M${[...top, ...bottom].join("L")}Z`;
    }
    return { X, Y, low, high, paths, area, names: fns.map((f) => f.tex) };
  }, [curves, from, to, shade, points]);
  const { X, Y } = plot;
  const x0 = X(Math.max(from, Math.min(to, 0))), y0 = Y(0);
  return (
    <figure className="drawing">
      <svg viewBox={`0 0 ${W} ${H}`} role="img" aria-label={`Đồ thị ${curves.map((c) => `y = ${c}`).join(" và ")}`}>
        {plot.area && <path className="area" d={plot.area} />}
        <g className="axis">
          <path d={`M8 ${y0}H${W - 6}m-8-4l8 4l-8 4M${x0} ${H - 4}V6m-4 8l4-8l4 8`} />
          {ticks(from, to).map((t) => <g key={t}><path d={`M${X(t)} ${y0 - 3}v6`} /><text x={X(t)} y={y0 + 16} textAnchor="middle">{label(t)}</text></g>)}
          {ticks(plot.low, plot.high).map((t) => <g key={t}><path d={`M${x0 - 3} ${Y(t)}h6`} /><text x={x0 - 7} y={Y(t) + 4} textAnchor="end">{label(t)}</text></g>)}
          <text x={W - 12} y={y0 - 9}>x</text><text x={x0 + 9} y={14}>y</text>
        </g>
        {plot.paths.map((d, i) => <path key={i} className="curve" pathLength={1} d={d} stroke={CHALKS[i]} />)}
        {points.map(([x, y], i) => <g key={i} className="dot"><path d={`M${X(x)} ${y0}V${Y(y)}H${x0}`} /><circle cx={X(x)} cy={Y(y)} r={5} /></g>)}
      </svg>
      <figcaption>{plot.names.map((n, i) => <span key={i} style={{ color: CHALKS[i] }}><MathText>{`$y = ${n}$`}</MathText></span>)}</figcaption>
    </figure>
  );
}

type VariationData = { derivative: string; pieces: { cells: { x: string; y: string; zero: boolean }[]; signs: number[] }[] };
const signed = (tex: string) => (tex === "\\infty" ? "+\\infty" : tex);

export function Variation({ f }: { f: string }) {
  const [data, setData] = useState<VariationData | null>(null);
  const [failed, setFailed] = useState(false);
  useEffect(() => {
    const stop = new AbortController();
    fetch("/api/variation", { method: "POST", signal: stop.signal, headers: { "Content-Type": "application/json" }, body: JSON.stringify({ f }) })
      .then(async (r) => (r.ok ? setData(await r.json()) : setFailed(true)))
      .catch(() => { if (!stop.signal.aborted) setFailed(true); });
    return () => stop.abort();
  }, [f]);
  const name = useMemo(() => parseFunction(f).tex, [f]);
  if (failed) return null;
  if (!data) return <p className="drawing pending">Đang tính bảng biến thiên</p>;

  // Mỗi mốc x là một cột, giữa hai mốc là cột mũi tên; hai khoảng xác định kề nhau chung một mốc với hai vạch đứng.
  type Column = { x?: string; mark?: string; values: { tex: string; level: "top" | "bottom" }[]; bar?: boolean; arrow?: number };
  const columns: Column[] = [];
  data.pieces.forEach((piece, p) => {
    piece.cells.forEach((cell, i) => {
      const before = piece.signs[i - 1], after = piece.signs[i];
      const level = (before ?? -after) > 0 ? "top" as const : "bottom" as const;
      const value = { tex: signed(cell.y), level };
      const last = columns.at(-1);
      if (p > 0 && i === 0 && last?.x === cell.x) { last.values.push(value); last.bar = true; last.mark = undefined; } else {
        const open = !cell.zero && !cell.x.includes("infty") && data.pieces.length === 1 && cell.y.includes("infty");
        columns.push({ x: signed(cell.x), mark: cell.zero ? "0" : undefined, values: [value], bar: open });
      }
      if (after) columns.push({ values: [], arrow: after });
    });
  });
  return (
    <figure className="drawing variation">
      <div className="scroller"><table>
        <tbody>
          <tr><th><MathText>$x$</MathText></th>{columns.map((c, i) => <td key={i}>{c.x && <MathText>{`$${c.x}$`}</MathText>}</td>)}</tr>
          <tr><th><MathText>{"$y'$"}</MathText></th>{columns.map((c, i) => <td key={i} className={c.bar ? "wall" : ""}>{c.arrow ? (c.arrow > 0 ? "+" : "−") : c.mark}</td>)}</tr>
          <tr className="tall"><th><MathText>$y$</MathText></th>{columns.map((c, i) => (
            <td key={i} className={c.bar ? "wall" : ""}>
              {c.arrow
                ? <svg viewBox="0 0 90 70" aria-label={c.arrow > 0 ? "tăng" : "giảm"}><path d={c.arrow > 0 ? "M8 62L80 10m-12 0h12v12" : "M8 8L80 60m-12 0h12v-12"} /></svg>
                : <div className="ends">{c.values.map((v, k) => <span key={k} className={v.level}><MathText>{`$${v.tex}$`}</MathText></span>)}</div>}
            </td>))}</tr>
        </tbody>
      </table></div>
      <figcaption><MathText>{`$y = ${name}$`}</MathText></figcaption>
    </figure>
  );
}

const add = (a: Vec, b: Vec, k = 1): Vec => [a[0] + b[0] * k, a[1] + b[1] * k, a[2] + b[2] * k];
const dot = (a: Vec, b: Vec) => a[0] * b[0] + a[1] * b[1] + a[2] * b[2];
const cross = (a: Vec, b: Vec): Vec => [a[1] * b[2] - a[2] * b[1], a[2] * b[0] - a[0] * b[2], a[0] * b[1] - a[1] * b[0]];
const unit = (a: Vec): Vec => { const n = Math.hypot(...a) || 1; return [a[0] / n, a[1] / n, a[2] / n]; };

export function Space({ objects }: { objects: Solid[] }) {
  const [view, setView] = useState({ yaw: -0.6, pitch: 0.42 });
  const drag = useRef<{ x: number; y: number } | null>(null);
  const { center, size } = useMemo(() => {
    const marks: Vec[] = [[0, 0, 0]];
    for (const o of objects) {
      if (o.type === "point") marks.push(o.at);
      if (o.type === "sphere") marks.push(add(o.center, [o.r, o.r, o.r]), add(o.center, [-o.r, -o.r, -o.r]));
      if (o.type === "plane") marks.push(add([0, 0, 0], o.normal, -o.d / dot(o.normal, o.normal)));
    }
    const low = [0, 1, 2].map((i) => Math.min(...marks.map((m) => m[i]))), high = [0, 1, 2].map((i) => Math.max(...marks.map((m) => m[i])));
    return { center: low.map((l, i) => (l + high[i]) / 2) as Vec, size: Math.max(2, Math.hypot(...low.map((l, i) => high[i] - l)) / 2) };
  }, [objects]);
  const scale = (H / 2 - 34) / size;
  const P = (v: Vec): [number, number] => {
    const [x, y, z] = add(v, center, -1), c = Math.cos(view.yaw), s = Math.sin(view.yaw);
    const right = -x * s + y * c, depth = x * c + y * s;
    return [W / 2 + right * scale, H / 2 - (z * Math.cos(view.pitch) - depth * Math.sin(view.pitch)) * scale];
  };
  const path = (list: Vec[]) => `M${list.map((v) => P(v).map((n) => n.toFixed(1)).join(" ")).join("L")}`;
  const arrow = (a: Vec, b: Vec) => {
    const [x1, y1] = P(a), [x2, y2] = P(b), t = Math.atan2(y2 - y1, x2 - x1), k = 9;
    return `M${x1} ${y1}L${x2} ${y2}M${x2 - k * Math.cos(t - 0.4)} ${y2 - k * Math.sin(t - 0.4)}L${x2} ${y2}L${x2 - k * Math.cos(t + 0.4)} ${y2 - k * Math.sin(t + 0.4)}`;
  };
  const turn = (dx: number, dy: number) => setView((v) => ({ yaw: v.yaw - dx, pitch: Math.max(-0.2, Math.min(1.45, v.pitch + dy)) }));
  const reach = size * 0.9;
  return (
    <figure className="drawing space">
      <svg viewBox={`0 0 ${W} ${H}`} tabIndex={0} role="img" aria-label="Hình không gian Oxyz, kéo hoặc dùng phím mũi tên để xoay"
        onPointerDown={(e) => { drag.current = { x: e.clientX, y: e.clientY }; e.currentTarget.setPointerCapture(e.pointerId); }}
        onPointerMove={(e) => { if (!drag.current) return; turn((e.clientX - drag.current.x) / 130, (e.clientY - drag.current.y) / 130); drag.current = { x: e.clientX, y: e.clientY }; }}
        onPointerUp={() => { drag.current = null; }} onPointerCancel={() => { drag.current = null; }}
        onKeyDown={(e) => { const d = { ArrowLeft: [-0.12, 0], ArrowRight: [0.12, 0], ArrowUp: [0, -0.12], ArrowDown: [0, 0.12] }[e.key]; if (d) { e.preventDefault(); turn(d[0], d[1]); } }}>
        {objects.map((o, i) => {
          if (o.type !== "plane") return null;
          const n = unit(o.normal), foot = add(center, o.normal, -(dot(o.normal, center) + o.d) / dot(o.normal, o.normal));
          const u = unit(cross(n, Math.abs(n[2]) < 0.9 ? [0, 0, 1] : [1, 0, 0])), v = cross(n, u);
          const corner = (a: number, b: number) => add(add(foot, u, a * reach), v, b * reach);
          return <path key={i} className="plane" d={`${path([corner(1, 1), corner(-1, 1), corner(-1, -1), corner(1, -1)])}Z`} />;
        })}
        <g className="axis">
          {([["x", [1, 0, 0]], ["y", [0, 1, 0]], ["z", [0, 0, 1]]] as [string, Vec][]).map(([name, d]) => {
            const end = add([0, 0, 0], d, size * 1.05), [x, y] = P(end);
            return <g key={name}><path d={arrow([0, 0, 0], end)} /><text x={x + 7} y={y - 5}>{name}</text></g>;
          })}
          <text x={P([0, 0, 0])[0] - 14} y={P([0, 0, 0])[1] + 14}>O</text>
        </g>
        {objects.map((o, i) => {
          if (o.type === "sphere") {
            const [x, y] = P(o.center), r = o.r * scale;
            return <g key={i} className="sphere"><circle cx={x} cy={y} r={r} /><ellipse cx={x} cy={y} rx={r} ry={Math.abs(r * Math.sin(view.pitch))} /></g>;
          }
          if (o.type === "vector") return <path key={i} className="vector" d={arrow(o.from, o.to)} />;
          if (o.type === "line") return <path key={i} className="line" d={path([o.from, o.to])} />;
          return null;
        })}
        {objects.map((o, i) => {
          if (o.type !== "point") return null;
          const [x, y] = P(o.at);
          return <g key={i} className="dot"><circle cx={x} cy={y} r={4.5} /><text x={x + 9} y={y - 8}>{o.name}({o.at.map(label).join("; ")})</text></g>;
        })}
      </svg>
      <figcaption>{objects.filter((o) => o.type === "plane").map((o, i) => <span key={i}><MathText>{`$${"label" in o ? o.label : ""}$`}</MathText></span>)}<small>Kéo để xoay hình</small></figcaption>
    </figure>
  );
}
