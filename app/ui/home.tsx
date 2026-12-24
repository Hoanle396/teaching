"use client";

import { useEffect, useMemo, useState } from "react";
import { EXAMS, makeQuestion, type ExamKind, type Topic } from "../../lib/exam";
import type { Grade } from "../../lib/grades";
import { makePlan, type Goal, type Mistake, type TopicProgress } from "../../lib/plan";
import { PROBLEMS } from "../../lib/problems";
import type { SessionRow } from "../../lib/store";
import { post, saveGrade, saveName, studentGrade, studentId, studentName } from "../../lib/student";
import { MAX_STATEMENT, type LessonProblem } from "../../lib/tutor";
import { GoalForm } from "./goal";
import { UploadIcon } from "./icons";
import { MathText } from "./math";
import { Head, type Tab } from "./shell";
import { Teacher } from "./teacher";

export type Me = { goal: Goal | null; topics: TopicProgress[]; mistakes: Mistake[]; recent: SessionRow[] };
type Props = {
  tab: Tab;
  me: Me | null;
  reload(): Promise<void>;
  ready: boolean;
  reading: boolean;
  error: string;
  unfinished: string;
  onGo(tab: Tab): void;
  onFile(file: File): void;
  onCancel(): void;
  onType(statement: string): void;
  onStart(problem: LessonProblem): void;
  onResume(session: SessionRow): void;
  onExam(kind: ExamKind): void;
  onPlacement(kind: ExamKind): void;
  onPractice(kind: ExamKind, topics: Topic[]): void;
  onTopic(kind: ExamKind, topic: Topic): void;
  onReview(kind: ExamKind, due: Mistake[]): void;
  onContinuePaper(): void;
};

const day = (ms: number) => new Date(ms).toLocaleDateString("vi-VN", { day: "numeric", month: "numeric" });
const number = (n: number) => n.toLocaleString("vi-VN", { maximumFractionDigits: 1 });
/** Viết thường giữa câu nhưng giữ tên riêng. */
const lower = (t: string) => t.toLowerCase().replace("viète", "Viète");
const textOf = (m: Mistake) => (m.source.kind === "bank" ? makeQuestion(m.source).statement : m.source.statement.split("\n")[0]);
const still = () => 0;

export function Home(p: Props) {
  const { me } = p;
  const [typed, setTyped] = useState("");
  const [over, setOver] = useState(false);
  const [name, setName] = useState("");
  const [grade, setGrade] = useState<Grade>(12);
  const [editing, setEditing] = useState(false);
  const [now] = useState(() => Date.now());

  useEffect(() => { setName(studentName()); setGrade(studentGrade()); }, []);
  useEffect(() => {
    if (!p.ready || p.reading) return;
    const paste = (e: ClipboardEvent) => { const f = e.clipboardData?.files[0]; if (f) { e.preventDefault(); p.onFile(f); } };
    addEventListener("paste", paste);
    return () => removeEventListener("paste", paste);
  });

  const goal = me?.goal ?? null, exam = goal?.exam ?? "thpt";
  const plan = useMemo(() => (goal && me ? makePlan(goal, me.topics, now) : null), [goal, me, now]);
  const due = me?.mistakes.filter((m) => m.due <= now) ?? [], bankDue = due.filter((m) => m.source.kind === "bank");
  const week = plan?.weeks[0];
  const rate = (t: Topic) => me?.topics.find((x) => x.topic === t);
  const pick = (e: React.ChangeEvent<HTMLInputElement>) => { const f = e.target.files?.[0]; e.target.value = ""; if (f) p.onFile(f); };

  async function saveGoal(who: string, level: Grade, next: Goal) {
    saveName(who); setName(who);
    saveGrade(level); setGrade(level);
    await post("/api/me", { student: studentId(), profile: { name: who, goal: next } }).catch(() => {});
    setEditing(false);
    await p.reload();
  }
  async function remember(m: Mistake) {
    await post("/api/me", { student: studentId(), review: { id: m.id, ok: true } }).catch(() => {});
    await p.reload();
  }
  const own = (m: Mistake): LessonProblem | null => m.source.kind !== "own" ? null : { statement: m.source.statement, solution: m.source.solution, verified: false, check: m.source.check === "ok" ? "ok" : "none", grade,
    background: "Em từng vướng bài này và hôm nay ôn lại. Đừng giảng lại từ đầu: hỏi em còn nhớ hướng làm không, để em tự nói từng bước, chỉ gỡ chỗ em quên." };

  const bar = (t: Topic) => { const r = rate(t), low = r && r.right / r.total < 0.6; return <><i className="meter"><b style={{ width: `${r ? Math.max(4, (r.right / r.total) * 100) : 0}%` }} className={low ? "low" : ""} /></i><small>{r ? `${r.right}/${r.total}` : "Chưa làm"}</small></>; };
  const strengths = <section className="card"><h2>Mạnh, yếu theo chủ đề</h2><ul className="topics read">{EXAMS[exam].topics.map((t) => <li key={t}><span>{t}</span>{bar(t)}</li>)}</ul></section>;
  const goalForm = <section className="card"><h2>{goal ? "Sửa mục tiêu" : "Đặt mục tiêu để có lộ trình riêng"}</h2><GoalForm name={name} grade={grade} goal={goal} onSave={(...a) => void saveGoal(...a)} onCancel={goal ? () => setEditing(false) : undefined} /></section>;
  const gauge = plan && goal && <>
    <p className="figure"><b>{plan.estimate === null ? "–" : number(plan.estimate)}</b><span>trên {plan.scale}, ước chừng nếu thi hôm nay</span></p>
    <div className="scale" aria-hidden="true">{plan.estimate !== null && <i style={{ width: `${(plan.estimate / plan.scale) * 100}%` }} />}<u style={{ left: `${Math.min(99, (goal.target / plan.scale) * 100)}%` }} /></div>
    <p className="muted">{EXAMS[goal.exam].label}. Mục tiêu {number(goal.target)}, còn {plan.daysLeft} ngày.{plan.estimate === null ? " Làm thêm bài để ước lượng được điểm." : ""}</p>
  </>;

  if (!me) return <main className="page"><p className="thinking" role="status">Đang mở<i /><i /><i /></p></main>;

  if (p.tab === "luyen-de") return (
    <main className="page">
      <Head title="Luyện đề" note="Mỗi lần mở là một đề mới. Làm xong máy chấm ngay, câu nào sai thì thầy giảng lại." />
      <div className="exams">{(Object.keys(EXAMS) as ExamKind[]).sort((a, b) => Number(b === exam) - Number(a === exam)).map((kind) => (
        <section key={kind} className="card">{goal?.exam === kind && <em className="tag">Kỳ thi của em</em>}<h2>{EXAMS[kind].label}</h2><p className="facts"><b>{EXAMS[kind].count}</b> câu <b>{EXAMS[kind].minutes}</b> phút</p><p className="muted">{EXAMS[kind].note}</p><button className={kind === exam ? "solid" : ""} onClick={() => p.onExam(kind)}>Vào thi</button></section>
      ))}</div>
      <section className="card">
        <h2>Luyện theo chủ đề</h2>
        <ul className="topics">{EXAMS[exam].topics.map((t) => <li key={t}><span>{t}</span>{bar(t)}<button onClick={() => p.onPractice(exam, [t])}>5 câu</button><button disabled={!p.ready} onClick={() => p.onTopic(exam, t)}>Thầy dạy</button></li>)}</ul>
      </section>
      <details className="card">
        <summary>20 bài mẫu lớp 12 để học thử với thầy</summary>
        <ul className="rows">{PROBLEMS.map((x) => <li key={x.id}><button className="row" disabled={!p.ready || p.reading} onClick={() => p.onStart({ statement: x.statement, solution: x.answer, verified: true, grade: 12 })}><span><MathText>{x.statement}</MathText></span><small>{x.topic}</small></button></li>)}</ul>
      </details>
    </main>
  );

  if (p.tab === "so-loi-sai") return (
    <main className="page">
      <Head title="Sổ lỗi sai" note="Câu làm sai tự vào đây. Thầy nhắc làm lại sau 1, 3, 7 rồi 16 ngày, đúng hết thì câu rời sổ.">{bankDue.length > 0 && <button className="solid" onClick={() => p.onReview(exam, bankDue)}>Ôn {bankDue.length} câu tới hạn</button>}</Head>
      {me.mistakes.length ? <section className="card"><ul className="tasks">{[...me.mistakes].sort((a, b) => a.due - b.due).map((m) => { const lesson = own(m); return (
        <li key={m.id}><div><span><MathText>{textOf(m)}</MathText></span><small className={m.due <= now ? "due" : ""}>{m.due <= now ? "Tới hạn ôn" : `Ôn lại ngày ${day(m.due)}`}{m.topic ? `, ${lower(m.topic)}` : ""}</small></div>
          {lesson ? <><button disabled={!p.ready} onClick={() => p.onStart(lesson)}>Ôn với thầy</button>{m.due <= now && <button onClick={() => void remember(m)}>Em nhớ rồi</button>}</> : <button onClick={() => p.onReview(exam, [m])}>Làm câu tương tự</button>}</li>
      ); })}</ul></section> : <section className="card empty"><Teacher phase="ready" listening={false} level={still} /><div><h2>Sổ đang trống</h2><p>Làm một bài luyện, câu nào sai thầy sẽ ghi vào đây giúp em.</p><button className="solid" onClick={() => p.onGo("luyen-de")}>Đi luyện đề</button></div></section>}
    </main>
  );

  if (p.tab === "tien-do") return (
    <main className="page">
      <Head title="Tiến độ" note="Tính từ các câu em đã làm, nên càng làm nhiều càng sát.">{goal && !editing && <><button onClick={() => setEditing(true)}>Sửa mục tiêu</button><a className="btn" href={`/bao-cao?student=${studentId()}`}>Báo cáo tuần</a></>}</Head>
      {!goal || editing ? goalForm : <div className="split">
        <div className="stack"><section className="card"><h2>Điểm ước chừng</h2>{gauge}</section>{strengths}</div>
        <section className="card"><h2>Lộ trình {plan!.weeks.length} tuần tới</h2><ol className="weeks">{plan!.weeks.map((w, i) => <li key={w.from}><b>{i ? `Từ ${day(Date.parse(w.from))}` : "Tuần này"}</b><span>{w.topics.join("; ")}</span>{w.mock && <em className="tag">Thi thử</em>}</li>)}</ol></section>
      </div>}
      {(!goal || editing) && strengths}
    </main>
  );

  return (
    <main className="page">
      <section className={over ? "ask over" : "ask"} aria-busy={p.reading}
        onDragOver={(e) => { e.preventDefault(); setOver(true); }} onDragLeave={() => setOver(false)}
        onDrop={(e) => { e.preventDefault(); setOver(false); const f = e.dataTransfer.files[0]; if (f && p.ready && !p.reading) p.onFile(f); }}>
        <div>
          <h1>{name ? `${name} ơi, vướng bài nào?` : "Em đang vướng bài nào?"}</h1>
          <p>Gửi đề, thầy giải từng bước hoặc giảng cho em nghe trên bảng.</p>
          {!p.ready && <p className="alert" role="alert">Chưa có khóa AI. Mở tệp .env, điền FREEAI_API_KEY hoặc ANTHROPIC_API_KEY rồi chạy lại.</p>}
          {p.error && <p className="alert" role="alert">{p.error}</p>}
          {p.reading ? <p className="thinking" role="status">Thầy đang đọc đề<i /><i /><i /><button onClick={p.onCancel}>Hủy</button></p> : <>
            <form onSubmit={(e) => { e.preventDefault(); if (typed.trim()) p.onType(typed.trim()); }}>
              <input value={typed} onChange={(e) => setTyped(e.target.value)} maxLength={MAX_STATEMENT} aria-label="Gõ đề" placeholder="Gõ đề, ví dụ: tìm cực trị của y = x^3 - 3x + 1" />
              <button disabled={!typed.trim() || !p.ready}>Gửi</button>
            </form>
            <div className="pick">
              <label className={p.ready ? "file main" : "file main disabled"}><UploadIcon />Tải ảnh hoặc PDF<input type="file" accept="image/*,application/pdf" disabled={!p.ready} onChange={pick} /></label>
              <label className={p.ready ? "file camera" : "file camera disabled"}>Chụp đề<input type="file" accept="image/*" capture="environment" disabled={!p.ready} onChange={pick} /></label>
              <span>Kéo thả hoặc dán ảnh vào đây cũng được</span>
            </div>
          </>}
        </div>
        <Teacher phase={p.reading ? "thinking" : "ready"} listening={false} level={still} />
      </section>

      {!goal ? goalForm : <div className="split">
        <section className="card"><h2>Việc hôm nay</h2>
          <ul className="tasks">
            {!me.topics.length && <li><div><b>Kiểm tra đầu vào</b><small>Khoảng 10 câu, để biết nên bắt đầu từ đâu.</small></div><button className="solid" onClick={() => p.onPlacement(exam)}>Làm bài</button></li>}
            {bankDue.length > 0 && <li><div><b>Ôn {bankDue.length} câu từng sai</b><small>Cùng dạng, số khác.</small></div><button className="solid" onClick={() => p.onReview(exam, bankDue)}>Ôn ngay</button></li>}
            {me.topics.length > 0 && week && <li><div><b>Luyện {lower(week.topics[0])}</b><small>Phần đáng học nhất tuần này{week.topics[1] ? `, rồi tới ${lower(week.topics[1])}` : ""}.</small></div><button className={bankDue.length ? "" : "solid"} onClick={() => p.onPractice(exam, week.topics)}>5 câu</button><button onClick={() => p.onTopic(exam, week.topics[0])} disabled={!p.ready}>Thầy dạy</button></li>}
            {p.unfinished && <li><div><b>Làm tiếp bài đang dở</b><small>{p.unfinished}</small></div><button onClick={p.onContinuePaper}>Mở lại</button></li>}
          </ul>
        </section>
        <section className="card"><h2>Mục tiêu</h2>{gauge}<button onClick={() => p.onGo("tien-do")}>Xem lộ trình</button></section>
      </div>}

      {me.recent.length > 0 && <section className="card"><h2>Học tiếp</h2>
        <ul className="rows">{me.recent.map((s) => <li key={s.id}><button className="row" disabled={!p.ready || p.reading} onClick={() => p.onResume(s)}><span><MathText>{s.data.problem.statement.split("\n")[0]}</MathText></span><small>{day(s.updatedAt)}{s.summary?.stuck[0] ? <>, còn vướng: <MathText>{s.summary.stuck[0]}</MathText></> : null}</small></button></li>)}</ul>
      </section>}
    </main>
  );
}
