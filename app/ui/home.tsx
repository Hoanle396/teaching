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
import { MathText } from "./math";

type Me = { goal: Goal | null; topics: TopicProgress[]; mistakes: Mistake[]; recent: SessionRow[] };
type Props = {
  ready: boolean;
  reading: boolean;
  error: string;
  unfinished: string;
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
  onSettings(): void;
};

const day = (ms: number) => new Date(ms).toLocaleDateString("vi-VN", { day: "numeric", month: "numeric" });
const number = (n: number) => n.toLocaleString("vi-VN", { maximumFractionDigits: 1 });
/** Viết thường giữa câu nhưng giữ tên riêng. */
const lower = (t: string) => t.toLowerCase().replace("viète", "Viète");
const textOf = (m: Mistake) => (m.source.kind === "bank" ? makeQuestion(m.source).statement : m.source.statement.split("\n")[0]);

export function Home(p: Props) {
  const [typed, setTyped] = useState("");
  const [over, setOver] = useState(false);
  const [name, setName] = useState("");
  const [grade, setGrade] = useState<Grade>(12);
  const [me, setMe] = useState<Me | null>(null);
  const [editing, setEditing] = useState(false);
  const [now] = useState(() => Date.now());

  const load = () => fetch(`/api/me?student=${studentId()}`).then((r) => (r.ok ? r.json() : null)).then((d) => { if (d) setMe(d); }).catch(() => {});
  useEffect(() => { setName(studentName()); setGrade(studentGrade()); void load(); }, []);
  useEffect(() => {
    if (!p.ready || p.reading) return;
    const paste = (e: ClipboardEvent) => { const f = e.clipboardData?.files[0]; if (f) { e.preventDefault(); p.onFile(f); } };
    addEventListener("paste", paste);
    return () => removeEventListener("paste", paste);
  });

  const goal = me?.goal ?? null, exam = goal?.exam ?? "thpt";
  const plan = useMemo(() => (goal && me ? makePlan(goal, me.topics, now) : null), [goal, me, now]);
  const due = me?.mistakes.filter((m) => m.due <= now) ?? [];
  const bankDue = due.filter((m) => m.source.kind === "bank");
  const week = plan?.weeks[0];
  const pick = (e: React.ChangeEvent<HTMLInputElement>) => { const f = e.target.files?.[0]; e.target.value = ""; if (f) p.onFile(f); };
  const rate = (t: Topic) => me?.topics.find((x) => x.topic === t);

  async function saveGoal(who: string, level: Grade, next: Goal) {
    saveName(who); setName(who);
    saveGrade(level); setGrade(level);
    await post("/api/me", { student: studentId(), profile: { name: who, goal: next } }).catch(() => {});
    setEditing(false);
    await load();
  }
  async function remember(m: Mistake) {
    await post("/api/me", { student: studentId(), review: { id: m.id, ok: true } }).catch(() => {});
    await load();
  }
  const own = (m: Mistake): LessonProblem | null => m.source.kind !== "own" ? null : { statement: m.source.statement, solution: m.source.solution, verified: false, check: m.source.check === "ok" ? "ok" : "none", grade,
    background: "Em từng vướng bài này và hôm nay ôn lại. Đừng giảng lại từ đầu: hỏi em còn nhớ hướng làm không, để em tự nói từng bước, chỉ gỡ chỗ em quên." };

  return (
    <div className="home">
      <section className={over ? "welcome over" : "welcome"} aria-busy={p.reading}
        onDragOver={(e) => { e.preventDefault(); setOver(true); }} onDragLeave={() => setOver(false)}
        onDrop={(e) => { e.preventDefault(); setOver(false); const f = e.dataTransfer.files[0]; if (f && p.ready && !p.reading) p.onFile(f); }}>
        <header><strong>Thầy Toán</strong><button onClick={p.onSettings}>Cài đặt</button></header>
        <div className="pitch">
          <div>
            <h1>{name ? `${name} ơi, vướng bài nào?` : "Em đang vướng bài nào?"}</h1>
            <p>Gửi đề để xem lời giải từng bước, hoặc nghe thầy giảng trên bảng.</p>
            {!p.ready && <p className="alert" role="alert">Chưa có khóa AI. Mở tệp .env, điền FREEAI_API_KEY hoặc ANTHROPIC_API_KEY rồi chạy lại.</p>}
            {p.error && <p className="alert" role="alert">{p.error}</p>}
            {p.reading ? <p className="thinking" role="status">Thầy đang đọc đề<i /><i /><i /><button onClick={p.onCancel}>Hủy</button></p> : <>
              <div className="pick">
                <label className={p.ready ? "file main" : "file main disabled"}>Chọn ảnh hoặc PDF<input type="file" accept="image/*,application/pdf" disabled={!p.ready} onChange={pick} /></label>
                <label className={p.ready ? "file camera" : "file camera disabled"}>Chụp đề<input type="file" accept="image/*" capture="environment" disabled={!p.ready} onChange={pick} /></label>
              </div>
              <p className="tip">Kéo thả vào bảng hoặc dán ảnh chụp màn hình cũng được. Chữ viết tay cũng đọc được.</p>
              <form onSubmit={(e) => { e.preventDefault(); if (typed.trim()) p.onType(typed.trim()); }}>
                <input value={typed} onChange={(e) => setTyped(e.target.value)} maxLength={MAX_STATEMENT} aria-label="Gõ đề" placeholder="Hoặc gõ đề: tìm cực trị của y = x^3 - 3x + 1" />
                <button disabled={!typed.trim() || !p.ready}>Gửi</button>
              </form>
            </>}
          </div>
          <svg className="sketch" viewBox="0 0 420 320" aria-hidden="true">
            <path className="fill" d="M150 252C190 246 236 214 276 128V252Z" />
            <path className="ax" d="M20 252H400m-10-6l10 6l-10 6M84 306V18m-6 10l6-10l6 10" />
            <path className="c1" pathLength="1" d="M34 236C100 268 214 262 300 60" />
            <path className="c2" pathLength="1" d="M150 252V247M276 252V128" />
            <text x="146" y="276">a</text><text x="272" y="276">b</text>
            <g transform="translate(292 176)"><path className="c3" pathLength="1" d="M12 0C2-2 2 12 2 26S2 54-8 52" /><text x="10" y="4" className="s">b</text><text x="4" y="58" className="s">a</text><text x="20" y="34">f(x)dx</text></g>
          </svg>
        </div>
      </section>

      {me && <div className="shelf">
        <section>
          {!goal || editing ? <>
            <h2>{goal ? "Sửa mục tiêu" : "Đặt mục tiêu để có lộ trình riêng"}</h2>
            <GoalForm name={name} grade={grade} goal={goal} onSave={(...a) => void saveGoal(...a)} onCancel={goal ? () => setEditing(false) : undefined} />
          </> : <>
            <h2>Hôm nay</h2>
            <ul className="today">
              {!me.topics.length && <li><div><b>Kiểm tra đầu vào</b><span>Khoảng 10 câu, để biết nên bắt đầu từ đâu.</span></div><button className="solid" onClick={() => p.onPlacement(exam)}>Làm bài</button></li>}
              {bankDue.length > 0 && <li><div><b>Ôn {bankDue.length} câu từng sai</b><span>Cùng dạng, số khác. Làm đúng thì lâu hơn mới gặp lại.</span></div><button className="solid" onClick={() => p.onReview(exam, bankDue)}>Ôn ngay</button></li>}
              {me.topics.length > 0 && week && <li><div><b>Luyện {lower(week.topics[0])}</b><span>Phần đáng học nhất tuần này{week.topics[1] ? `, rồi tới ${lower(week.topics[1])}` : ""}.</span></div><button onClick={() => p.onPractice(exam, week.topics)}>5 câu</button><button onClick={() => p.onTopic(exam, week.topics[0])} disabled={!p.ready}>Thầy dạy</button></li>}
              {p.unfinished && <li><div><b>Làm tiếp bài đang dở</b><span>{p.unfinished}</span></div><button onClick={p.onContinuePaper}>Mở lại</button></li>}
            </ul>
          </>}
        </section>

        <section>
          <h2>Luyện đề</h2>
          <div className="drills">{(Object.keys(EXAMS) as ExamKind[]).sort((a, b) => Number(b === exam) - Number(a === exam)).map((kind) => (
            <button key={kind} onClick={() => p.onExam(kind)}><b>{EXAMS[kind].label}</b><span>{EXAMS[kind].note}</span></button>
          ))}</div>
        </section>

        <section>
          <h2>Sổ lỗi sai</h2>
          {me.mistakes.length ? <ul className="mistakes">{[...me.mistakes].sort((a, b) => a.due - b.due).slice(0, 4).map((m) => { const lesson = own(m); return (
            <li key={m.id}><div><span><MathText>{textOf(m)}</MathText></span><small className={m.due <= now ? "due" : ""}>{m.due <= now ? "Tới hạn ôn" : `Ôn lại ngày ${day(m.due)}`}{m.topic ? `, ${lower(m.topic)}` : ""}</small></div>
              {lesson ? <><button disabled={!p.ready} onClick={() => p.onStart(lesson)}>Ôn với thầy</button>{m.due <= now && <button onClick={() => void remember(m)}>Em nhớ rồi</button>}</> : <button onClick={() => p.onReview(exam, [m])}>Làm câu tương tự</button>}</li>
          ); })}</ul> : <p className="empty">Câu nào làm sai sẽ tự vào đây. Thầy nhắc em làm lại sau 1, 3, 7 rồi 16 ngày.</p>}
          {me.mistakes.length > 4 && <p className="muted">Còn {me.mistakes.length - 4} câu nữa trong sổ.</p>}
        </section>

        <section>
          <h2>Em đang tới đâu</h2>
          {plan && goal && !editing && <div className="gauge">
            <p>{plan.estimate === null ? "Chưa đủ dữ liệu để ước lượng điểm." : <>Nếu thi hôm nay, ước chừng <b>{number(plan.estimate)}</b> trên {plan.scale}.</>} Mục tiêu <b>{number(goal.target)}</b>, còn {plan.daysLeft} ngày.</p>
            <div className="scale" aria-hidden="true">{plan.estimate !== null && <i style={{ width: `${(plan.estimate / plan.scale) * 100}%` }} />}<u style={{ left: `${(goal.target / plan.scale) * 100}%` }} /></div>
            <button className="quiet" onClick={() => setEditing(true)}>Sửa mục tiêu</button><a className="quiet" href={`/bao-cao?student=${studentId()}`}>Báo cáo tuần cho phụ huynh</a>
          </div>}
          <ul className="topics">{EXAMS[exam].topics.map((t) => { const r = rate(t), low = r && r.right / r.total < 0.6; return (
            <li key={t}><span>{t}</span><i><b style={{ width: `${r ? Math.max(4, (r.right / r.total) * 100) : 0}%` }} className={low ? "low" : ""} /></i><small>{r ? `${r.right}/${r.total}` : "Chưa làm"}</small>
              <button onClick={() => p.onPractice(exam, [t])}>Luyện</button><button disabled={!p.ready} onClick={() => p.onTopic(exam, t)}>Học</button></li>
          ); })}</ul>
          {plan && <details><summary>Lộ trình {plan.weeks.length} tuần tới</summary>
            <ol className="weeks">{plan.weeks.map((w, i) => <li key={w.from}><b>{i ? `Từ ${day(Date.parse(w.from))}` : "Tuần này"}</b><span>{w.topics.join("; ")}{w.mock ? ". Cuối tuần thi thử một đề" : ""}</span></li>)}</ol>
            <p className="muted">Lộ trình tính lại sau mỗi bài em làm: phần nào yếu mà nhiều điểm thì lên trước.</p></details>}
        </section>

        {me.recent.length > 0 && <section>
          <h2>Học tiếp</h2>
          <ul className="recent">{me.recent.map((s) => (
            <li key={s.id}><button disabled={!p.ready || p.reading} onClick={() => p.onResume(s)}>
              <span><MathText>{s.data.problem.statement.split("\n")[0]}</MathText></span>
              <small>{day(s.updatedAt)}{s.summary?.stuck[0] ? <>, còn vướng: <MathText>{s.summary.stuck[0]}</MathText></> : null}</small>
            </button></li>
          ))}</ul>
        </section>}

        <details>
          <summary>20 bài mẫu lớp 12 có đáp án đã kiểm chứng</summary>
          <ul className="samples">{PROBLEMS.map((x) => (
            <li key={x.id}><button disabled={!p.ready || p.reading} onClick={() => p.onStart({ statement: x.statement, solution: x.answer, verified: true, grade: 12 })}><b>{x.topic}</b><span><MathText>{x.statement}</MathText></span></button></li>
          ))}</ul>
        </details>
      </div>}
    </div>
  );
}
