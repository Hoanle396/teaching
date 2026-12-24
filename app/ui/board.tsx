"use client";

import { memo } from "react";
import type { BoardItem } from "../../lib/board";
import { casioGuide, MODEL } from "../../lib/casio";
import type { Placed } from "../../lib/use-tutor";
import { Graph, Space, Variation } from "./drawings";
import { MathText } from "./math";

const KIND: Record<string, string> = { SHIFT: "shift", ALPHA: "alpha" };

export function Casio({ tool, args }: { tool: string; args: string[] }) {
  const guide = casioGuide(tool, args);
  return (
    <figure className="drawing casio">
      <figcaption><b>{guide.title}</b><small>Casio {MODEL}</small></figcaption>
      <ol>{guide.steps.map((s, i) => (
        <li key={i}><p>{s.note}</p><div>{s.keys.map((p, j) => <kbd key={j} className={KIND[p.key] ?? (/^[\d.]+$/.test(p.key) ? "digit" : "")}>{p.key}{p.as && <small>{p.as}</small>}</kbd>)}</div></li>
      ))}</ol>
      {guide.screen && <output>{guide.screen}</output>}
    </figure>
  );
}

const Item = memo(function Item({ item, onAsk }: { item: BoardItem; onAsk?(tex: string): void }) {
  switch (item.kind) {
    case "note": return <p className="chalk-note"><MathText>{item.text}</MathText></p>;
    case "graph": return <Graph item={item} />;
    case "variation": return <Variation f={item.f} />;
    case "casio": return <Casio tool={item.tool} args={item.args} />;
    case "space": return <Space objects={item.objects} />;
    case "write": {
      const line = <MathText>{`$\\displaystyle ${item.tex}$`}</MathText>;
      return onAsk ? <button className="chalk-line" title="Bấm để hỏi thầy chỗ này" onClick={() => onAsk(item.tex)}>{line}</button> : <div className="chalk-line">{line}</div>;
    }
  }
});

/** Những gì thầy đã viết; nét của câu đang nói được tô sáng. */
export function BoardItems({ items, tag, onAsk }: { items: Placed[]; tag: number; onAsk?(tex: string): void }) {
  const shown = items.filter((p) => p.at <= tag);
  const latest = shown.at(-1)?.at;
  return shown.map((p) => <div key={p.id} className={p.at === latest && p.at > 0 ? "stroke now" : "stroke"}><Item item={p.item} onAsk={onAsk} /></div>);
}
