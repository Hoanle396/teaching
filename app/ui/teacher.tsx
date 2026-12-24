"use client";

import { useEffect, useRef } from "react";
import type { Phase } from "../../lib/use-tutor";

/** Thầy ở góc bảng: mắt nhìn lên khi nghĩ, nghiêng đầu khi nghe, miệng mở theo độ to của tiếng nói. */
export function Teacher({ phase, listening, level }: { phase: Phase; listening: boolean; level(): number }) {
  const mouth = useRef<SVGEllipseElement>(null);
  const read = useRef(level);
  read.current = level;
  useEffect(() => {
    if (phase !== "speaking") return;
    let frame = 0, open = 0;
    const tick = () => {
      open += (read.current() - open) * 0.45;
      mouth.current?.setAttribute("ry", String(1.6 + open * 7));
      frame = requestAnimationFrame(tick);
    };
    tick();
    return () => cancelAnimationFrame(frame);
  }, [phase]);
  const eyes = phase === "thinking" ? "translate(2 -3)" : "";
  return (
    <svg className={`teacher ${phase} ${listening ? "listening" : ""}`} viewBox="0 0 100 100" aria-hidden="true">
      <path d="M14 100c2-20 16-28 36-28s34 8 36 28Z" fill="#e9eef7" />
      <path d="M43 72l7 10 7-10-3 28h-8Z" fill="#ffc426" />
      <g className="head">
        <rect x="43" y="60" width="14" height="16" rx="6" fill="#d99e78" />
        <ellipse cx="50" cy="42" rx="23" ry="26" fill="#efbb94" />
        <circle cx="27" cy="45" r="4.5" fill="#e5ab83" /><circle cx="73" cy="45" r="4.5" fill="#e5ab83" />
        <path d="M26 40C22 18 38 10 52 11c16 0 26 10 22 29-3-8-6-12-11-15-9 5-22 5-29 2-4 3-6 7-8 13Z" fill="#2c2430" />
        <g transform={eyes}><g className="eyes" fill="#2c2430"><circle cx="41" cy="43" r="2.6" /><circle cx="59" cy="43" r="2.6" /></g></g>
        <g fill="none" stroke="#2c2430" strokeWidth="1.8"><circle cx="41" cy="43" r="7.5" /><circle cx="59" cy="43" r="7.5" /><path d="M48.5 42h3M33.5 41l-5-1M66.5 41l5-1" /></g>
        <path d="M34 33q6-6 12-2M54 31q6-4 12 2" fill="none" stroke="#2c2430" strokeWidth="2.2" strokeLinecap="round" />
        <path d="M50 46q3 5-1 6" fill="none" stroke="#c98a63" strokeWidth="1.8" strokeLinecap="round" />
        {phase === "speaking" ? <ellipse ref={mouth} cx="50" cy="58" rx="6" ry="1.6" fill="#7c2f2c" /> : <path d="M43 56q7 7 14 0" fill="none" stroke="#7c2f2c" strokeWidth="2.6" strokeLinecap="round" />}
      </g>
    </svg>
  );
}
