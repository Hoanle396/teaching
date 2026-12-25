"use client";

import { useEffect, useMemo, useRef, useState } from "react";
import { EXAMS, grade, makeQuestion, score, vi, type ExamKind, type ExamQuestion, type Ref, type Response } from "../../lib/exam";
import type { Attempt } from "../../lib/store";
import { MathText } from "./math";
import { Head } from "./shell";

/** `exam` tính giờ và chấm theo thang điểm của kỳ thi; các loại khác là bài ngắn. */
export type Paper = { kind: "exam" | "practice" | "placement" | "review" | "similar"; exam: ExamKind; refs: Ref[]; startedAt: number; responses: Response[]; done: boolean };
const PARTS = { 1: "Chọn một phương án", 2: "Mỗi ý chọn đúng hoặc sai", 3: "Điền đáp số" };
const TITLES = { practice: "Luyện nhanh", placement: "Kiểm tra đầu vào", review: "Ôn lại câu từng sai", similar: "Câu tương tự" };

export const newPaper = (kind: Paper["kind"], exam: ExamKind, refs: Ref[]): Paper => ({ kind, exam, refs, startedAt: Date.now(), responses: [], done: false });

const answered = (q: ExamQuestion, r: Response) => (q.part === 2 ? Array.isArray(r) && q.claims.every((_, i) => typeof r[i] === "boolean") : r !== undefined && r !== "");
const letter = (i: number) => "ABCD"[i];

/** Đề, lời giải và câu trả lời của em viết thành chữ, để thầy giảng lại. */
export function toLesson(q: ExamQuestion, r: Response, background?: string) {
  const list = q.part === 1 ? q.options.map((o, i) => `${letter(i)}. ${o}`).join("\n") : q.part === 2 ? q.claims.map((c, i) => `${"abcd"[i]}) ${c.text}`).join("\n") : "";
  const right = q.part === 1 ? `${letter(q.answer)}, tức ${q.options[q.answer]}` : q.part === 2 ? q.claims.map((c, i) => `${"abcd"[i]} ${c.truth ? "đúng" : "sai"}`).join(", ") : `$${vi(q.answer)}$`;
  const mine = !answered(q, r) && !Array.isArray(r) ? "bỏ trống" : q.part === 1 ? `${letter(r as number)}, tức ${q.options[r as number]}` : q.part === 2 ? q.claims.map((_, i) => { const v = (r as (boolean | null)[])[i]; return `${"abcd"[i]} ${v === true ? "đúng" : v === false ? "sai" : "bỏ trống"}`; }).join(", ") : String(r);
  return { statement: [q.statement, list].filter(Boolean).join("\n"), solution: `${right}. ${q.solution}`, verified: true, background: background ?? `Em vừa làm câu này trong bài luyện và trả lời: ${mine}. Nếu em trả lời khác đáp án thì lượt đầu nói vì sao câu trả lời đó sai, rồi giảng cách làm đúng.` };
}

export function Exam({ paper, onChange, onDone, onTeach, onSimilar, onExit }: {
  paper: Paper;
  onChange(p: Paper): void;
  onDone(attempts: Attempt[]): void;
  onTeach(problem: ReturnType<typeof toLesson>): void;
  onSimilar(ref: Ref): void;
  onExit(): void;
}) {
  const questions = useMemo(() => paper.refs.map(makeQuestion), [paper.refs]);
  const { minutes, label } = EXAMS[paper.exam];
  const [at, setAt] = useState(0);
  const [clock, setClock] = useState(() => Date.now());
  const top = useRef<HTMLElement>(null);
  const left = Math.max(0, Math.round((paper.startedAt + minutes * 60_000 - clock) / 1000));
  const timed = paper.kind === "exam" && !paper.done;
  const q = questions[at], r = paper.responses[at];
  const marks = questions.map((x, i) => grade(x, paper.responses[i]));
  const missing = questions.filter((x, i) => !answered(x, paper.responses[i])).length;

  function finish() {
    onChange({ ...paper, done: true });
    onDone(questions.map((x, i) => ({ topic: x.topic, ok: marks[i].ok, key: x.key, seed: x.seed })));
    setAt(0);
    top.current?.scrollIntoView();
  }
  const finishRef = useRef(finish);
  finishRef.current = finish;
  useEffect(() => {
    if (!timed) return;
    const t = setInterval(() => setClock(Date.now()), 1000);
    return () => clearInterval(t);
  }, [timed]);
  useEffect(() => { if (timed && left === 0) finishRef.current(); }, [timed, left]);

  function respond(value: Response) {
    if (paper.done) return;
    const responses = questions.map((_, i) => (i === at ? value : paper.responses[i]));
    onChange({ ...paper, responses });
  }
  const total = score(paper.exam, questions, paper.responses);
  const right = marks.filter((m) => m.ok).length;
  const claim = (i: number) => (Array.isArray(r) ? r[i] : null);

  return (
    <main className="page exam" ref={top}>
      <Head title={paper.kind === "exam" ? label : TITLES[paper.kind]} note={paper.done ? (right < questions.length ? "Câu sai đã vào sổ lỗi sai, ngày mai thầy nhắc em làm lại câu tương tự." : "Đúng hết. Giỏi lắm!") : `${questions.length - missing} trên ${questions.length} câu đã làm`} onBack={onExit} back="Thoát bài làm" />
      <aside className="card progress">
        {timed && <time className={left < 300 ? "late" : ""} aria-label="Thời gian còn lại">{Math.floor(left / 60)}:{String(left % 60).padStart(2, "0")}</time>}
        {paper.done && <p className="figure"><b>{paper.kind === "exam" ? total.got.toLocaleString("vi-VN") : right}</b><span>trên {paper.kind === "exam" ? `${total.of} điểm` : `${questions.length} câu đúng`}</span></p>}
        <nav aria-label="Các câu">{questions.map((x, i) => (
          <button key={i} aria-current={i === at} className={paper.done ? (marks[i].ok ? "right" : "wrong") : answered(x, paper.responses[i]) ? "filled" : ""}
            aria-label={`Câu ${i + 1}${paper.done ? (marks[i].ok ? ", đúng" : ", sai") : answered(x, paper.responses[i]) ? ", đã làm" : ""}`} onClick={() => setAt(i)}>{i + 1}</button>
        ))}</nav>
        {!paper.done && <button className="solid" onClick={() => { if (!missing || confirm(`Còn ${missing} câu chưa làm xong. Vẫn nộp bài?`)) finish(); }}>Nộp bài</button>}
      </aside>

      <article className="card">
        <p className="part">{PARTS[q.part]}<span>{q.topic}</span></p>
        <p className="question"><b>Câu {at + 1}.</b> <MathText>{q.statement}</MathText></p>
        {q.part === 1 && <div className="options">{q.options.map((o, i) => (
          <button key={i} aria-pressed={r === i} disabled={paper.done} className={paper.done ? (i === q.answer ? "right" : r === i ? "wrong" : "") : ""} onClick={() => respond(i)}><b>{letter(i)}</b><MathText>{o}</MathText></button>
        ))}</div>}
        {q.part === 2 && <ul className="claims">{q.claims.map((c, i) => (
          <li key={i} className={paper.done ? (claim(i) === c.truth ? "right" : "wrong") : ""}>
            <p><b>{"abcd"[i]})</b> <MathText>{c.text}</MathText>{paper.done && <em>{c.truth ? "Đúng" : "Sai"}</em>}</p>
            <div>{[true, false].map((v) => <button key={String(v)} aria-pressed={claim(i) === v} disabled={paper.done} onClick={() => respond(q.claims.map((_, k) => (k === i ? v : claim(k))))}>{v ? "Đúng" : "Sai"}</button>)}</div>
          </li>
        ))}</ul>}
        {q.part === 3 && <label className="short">Đáp số<input key={at} inputMode="text" autoComplete="off" disabled={paper.done} value={typeof r === "string" ? r : ""} onChange={(e) => respond(e.target.value)} placeholder="Ví dụ: 2,5" maxLength={12} />
          {paper.done && <span className={marks[at].ok ? "right" : "wrong"}>{marks[at].ok ? "Đúng" : <>Đáp án: <MathText>{`$${vi(q.answer)}$`}</MathText></>}</span>}</label>}
        {paper.done && <div className="solution"><b>Lời giải.</b> <MathText>{q.solution}</MathText><div><button className="solid" onClick={() => onTeach(toLesson(q, r))}>Thầy giảng câu này</button><button onClick={() => onSimilar({ key: q.key, seed: q.seed })}>Làm câu tương tự</button></div></div>}
      </article>

      <div className="steps">
        <button disabled={at === 0} onClick={() => setAt(at - 1)}>Câu trước</button>
        <button disabled={at === questions.length - 1} onClick={() => setAt(at + 1)}>Câu sau</button>
      </div>
    </main>
  );
}
