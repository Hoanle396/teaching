"use client";

import { useState } from "react";
import { toImages, toProblemFile } from "../../lib/problem-file";
import type { Marking, Solution, Step } from "../../lib/solution";
import type { ProblemCheck, ProblemFile } from "../../lib/tutor";
import { Casio } from "./board";
import { MathText } from "./math";
import { Notebook } from "./notebook";
import { Head } from "./shell";

export const CHECK_TEXT: Record<ProblemCheck, string> = {
  ok: "Máy tính đã kiểm tra lại các phép tính chính.",
  mismatch: "Máy tính ra kết quả khác với lời giải này. Em nhớ so với đáp án của trường.",
  none: "Lời giải do AI viết, chưa kiểm tra lại được. Em nhớ so với đáp án của trường.",
};

/** Lời giải mở dần từng bước, để em kịp nghĩ trước khi xem. */
export function Steps({ solution, check, onAsk }: { solution: Solution; check: ProblemCheck; onAsk?(step: Step, n: number): void }) {
  const [open, setOpen] = useState(1);
  const { steps } = solution, done = open > steps.length;
  return (
    <div className="steps-list">
      <ol>{steps.slice(0, open).map((s, i) => (
        <li key={i}>
          <h3><MathText>{s.title}</MathText></h3>
          {s.why && <p className="why"><MathText>{s.why}</MathText></p>}
          <p><MathText>{s.work}</MathText></p>
          {onAsk && <button className="quiet" onClick={() => onAsk(s, i + 1)}>Hỏi thầy bước này</button>}
        </li>
      ))}</ol>
      {!done ? <div className="steps"><button className="solid" onClick={() => setOpen(open + 1)}>{open < steps.length ? "Xem bước tiếp" : "Xem đáp án"}</button>{open < steps.length && <button onClick={() => setOpen(steps.length + 1)}>Hiện hết</button>}</div> : <>
        <p className="answer"><b>Đáp án.</b> <MathText>{solution.answer || "Xem ở bước cuối."}</MathText></p>
        <p className={`check ${check}`}>{CHECK_TEXT[check]}</p>
        {(solution.quick || solution.casio) && <section className="quick"><h3>Cách làm nhanh</h3>{solution.quick && <p><MathText>{solution.quick}</MathText></p>}
          {solution.casio?.kind === "casio" && <div className="slate"><Casio tool={solution.casio.tool} args={solution.casio.args} /></div>}</section>}
      </>}
    </div>
  );
}

type Props = {
  statement: string;
  solution: Solution | null;
  check: ProblemCheck;
  error: string;
  saved: boolean;
  busy: string;
  marking: Marking | null;
  onBack(): void;
  onRetry(): void;
  onLearn(): void;
  onAsk(step: Step, n: number): void;
  onSimilar(): void;
  onSave(): void;
  onGrade(work: ProblemFile): void;
  onAskMark(line: string, note: string): void;
};
const VERDICT = { ok: "Đúng", wrong: "Sai", missing: "Thiếu" };

export function SolutionView(p: Props) {
  const [writing, setWriting] = useState(false);
  const [photoError, setPhotoError] = useState("");
  async function photo(file: File) {
    setPhotoError("");
    try {
      const pages = await toImages(file);
      if (pages.length > 1) throw new Error("Em gửi từng trang bài làm một nhé.");
      p.onGrade(await toProblemFile(pages[0]));
    } catch (e) { setPhotoError((e as Error).message); }
  }
  const first = p.marking?.marks.findIndex((m) => m.verdict === "wrong") ?? -1;
  return (
    <main className="page solving">
      <Head title="Lời giải từng bước" onBack={p.onBack}>
        <button className="solid" onClick={p.onLearn}>Vào học với thầy</button>
      </Head>
      <section className="card"><p className="question"><MathText>{p.statement}</MathText></p>
        <div className="steps">
          <button disabled={Boolean(p.busy)} onClick={p.onSimilar}>{p.busy === "similar" ? "Đang soạn câu mới" : "Cho em câu tương tự"}</button>
          <button disabled={p.saved} onClick={p.onSave}>{p.saved ? "Đã ở trong sổ" : "Lưu vào sổ lỗi sai"}</button>
        </div>
      </section>

      <section className="card">
        {p.error ? <div className="alert" role="alert"><p>{p.error}</p><button onClick={p.onRetry}>Thử lại</button></div>
          : p.solution ? <Steps solution={p.solution} check={p.check} onAsk={p.onAsk} />
          : <p className="thinking" role="status">Thầy đang giải và kiểm tra lại<i /><i /><i /></p>}
      </section>

      <section className="card">
        <h2>Chấm bài làm của em</h2>
        <p className="muted">Chụp hoặc viết bài làm, thầy xem từng dòng và chỉ ra sai từ đâu.</p>
        <div className="steps">
          <label className={p.busy ? "file disabled" : "file"}>Chụp bài làm<input type="file" accept="image/*" disabled={Boolean(p.busy)} onChange={(e) => { const f = e.target.files?.[0]; e.target.value = ""; if (f) void photo(f); }} /></label>
          <button aria-pressed={writing} onClick={() => setWriting((w) => !w)}>Viết vào vở</button>
        </div>
        {photoError && <p className="alert" role="alert">{photoError}</p>}
        <div className="pad" hidden={!writing}><Notebook hidden={false} busy={Boolean(p.busy)} onSubmit={p.onGrade} onClose={() => setWriting(false)} /></div>
        {p.busy === "grade" && <p className="thinking" role="status">Thầy đang chấm từng dòng<i /><i /><i /></p>}
        {p.marking && p.busy !== "grade" && <div className="marking">
          <p className="verdict">{p.marking.summary && <MathText>{p.marking.summary}</MathText>}</p>
          {p.marking.marks.length > 0 && <ol>{p.marking.marks.map((m, i) => (
            <li key={i} className={m.verdict === "ok" && first >= 0 && i > first ? "follows" : m.verdict}><div><span><MathText>{m.line}</MathText></span><em>{i === first ? "Sai từ đây" : m.verdict === "ok" && first >= 0 && i > first ? "Đúng theo dòng trên" : VERDICT[m.verdict]}</em></div>
              {m.note && <p><MathText>{m.note}</MathText></p>}
              {m.verdict !== "ok" && <button className="quiet" onClick={() => p.onAskMark(m.line, m.note)}>Hỏi thầy dòng này</button>}</li>
          ))}</ol>}
        </div>}
      </section>
    </main>
  );
}
