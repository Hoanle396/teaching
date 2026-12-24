"use client";

import { useEffect, useRef, useState } from "react";
import type { LiveMessage } from "../lib/live";
import { EXAMS, examRefs, makeQuestion, placementRefs, practiceRefs, similar, type ExamKind, type Topic } from "../lib/exam";
import { GRADES, type Grade } from "../lib/grades";
import type { Mistake } from "../lib/plan";
import { drawProblem, toImages, toProblemFile } from "../lib/problem-file";
import { type Marking, type Solution } from "../lib/solution";
import type { SessionRow } from "../lib/store";
import { post, saveGrade, studentGrade, studentId, studentName } from "../lib/student";
import { MAX_STATEMENT, MODELS, type LessonProblem, type ModelId, type ProblemCheck, type ProblemFile, type Question } from "../lib/tutor";
import { useTutor } from "../lib/use-tutor";
import { hasMyVoice } from "../lib/my-voice";
import { ENGINES, MY_VOICE, SPEAKERS, unlockSpeech, type EngineId, type SpeakerId } from "../lib/voice";
import { Exam, newPaper, toLesson, type Paper } from "./ui/exam";
import { Home, type Me } from "./ui/home";
import { Lesson } from "./ui/lesson";
import { MathText } from "./ui/math";
import { MyVoice } from "./ui/my-voice";
import { Head, Shell, TABS, type Tab } from "./ui/shell";
import { SolutionView } from "./ui/solution";

type Step = "home" | "choose" | "solution" | "lesson" | "exam";
type Solved = { steps: Solution; solution: string; check: ProblemCheck };

const OPENING = "Thầy giảng bài này cho em với.";
const PREVIEW = "Chào em, thầy là thầy Hoàn, gia sư Toán của em. Mình cùng tính tích phân từ 0 đến 1 nhé.";
const SPEAKER_KEY = "teacher-speaker", PAPER_KEY = "teacher-paper-2";

function load<T>(key: string): T | null {
  try { return JSON.parse(localStorage.getItem(key) ?? "null") as T | null; } catch { return null; }
}

/** Đề còn ký hiệu gõ kiểu x^3 ngoài dấu $ thì đọc lên sẽ ngọng, nên chỉ chào. Các phương án cũng không đọc. */
const greeting = (statement: string) => {
  const first = statement.split("\n")[0];
  return `Chào em. Mình cùng xem bài này nhé. ${/[\^_*/]/.test(first.replace(/\$[^$]+\$/g, "")) || first.length > 300 ? "" : first}`;
};

export function Study({ models, engines, mayEnroll }: { models: ModelId[]; engines: EngineId[]; mayEnroll: boolean }) {
  const [step, setStep] = useState<Step>("home");
  const [tab, setTab] = useState<Tab>("hom-nay");
  const [me, setMe] = useState<Me | null>(null);
  const [back, setBack] = useState<Step>("home");
  const [reading, setReading] = useState(false);
  const [model, setModel] = useState<ModelId>(models[0] ?? "auto/chat:free");
  const [engine, setEngine] = useState<EngineId>(engines[0]);
  const [speaker, setSpeaker] = useState<SpeakerId>(SPEAKERS[0].id);
  const [mine, setMine] = useState(false);
  const [questions, setQuestions] = useState<(Question & { image?: ProblemFile })[]>([]);
  const [picked, setPicked] = useState(0);
  const [editing, setEditing] = useState(false);
  const [error, setError] = useState("");
  const [problem, setProblem] = useState<LessonProblem | null>(null);
  const [grade, setGrade] = useState<Grade>(12);
  const [solving, setSolving] = useState(false);
  const [noted, setNoted] = useState(false);
  const [busy, setBusy] = useState("");
  const [marking, setMarking] = useState<Marking | null>(null);
  const [before, setBefore] = useState<Paper | null>(null);
  const [paper, setPaper] = useState<Paper | null>(null);
  const [session, setSession] = useState("");
  const [saved, setSaved] = useState(false);
  const [inspectors, setInspectors] = useState(0);
  const [overheard, setOverheard] = useState(false);
  const [opening, setOpening] = useState<{ n: number; text: string; lead: string }>({ n: 0, text: "", lead: "" });

  const job = useRef<AbortController | null>(null);
  const settings = useRef<HTMLDialogElement>(null);
  const pending = useRef<Promise<unknown> | null>(null);
  const calls = useRef(new Map<string, RTCPeerConnection>());
  const tutor = useTutor({ engine, model, problem, speaker, pending });
  const { phase, chat, board, paused } = tutor;
  const tutorRef = useRef(tutor);
  tutorRef.current = tutor;
  const ready = models.length > 0;

  useEffect(() => {
    const known = SPEAKERS.find((x) => x.id === localStorage.getItem(SPEAKER_KEY));
    if (known) setSpeaker(known.id);
    setPaper(load<Paper>(PAPER_KEY));
    setGrade(studentGrade());
    return () => job.current?.abort();
  }, []);

  // Mục đang xem nằm trên địa chỉ, để nút quay lại của trình duyệt và đường dẫn từ trang khác hoạt động.
  useEffect(() => {
    const sync = () => setTab(TABS.find((t) => `#${t.id}` === location.hash)?.id ?? "hom-nay");
    sync();
    addEventListener("hashchange", sync);
    return () => removeEventListener("hashchange", sync);
  }, []);
  async function reload() {
    try { const res = await fetch(`/api/me?student=${studentId()}`); if (res.ok) setMe(await res.json()); } catch { /* mất mạng thì giữ số liệu cũ */ }
  }
  useEffect(() => { if (step === "home") void reload(); }, [step]);

  function go(next: Tab) {
    if (step === "lesson") leave(); else job.current?.abort();
    setReading(false);
    setError("");
    setStep("home");
    location.hash = next;
  }

  function begin(): AbortController {
    job.current?.abort();
    return (job.current = new AbortController());
  }
  function keepPaper(p: Paper) {
    setPaper(p);
    localStorage.setItem(PAPER_KEY, JSON.stringify(p));
  }

  async function read(file: File) {
    const mine = begin();
    setError("");
    setReading(true);
    try {
      const pages = await Promise.all((await toImages(file)).map(async (page) => {
        const form = new FormData();
        form.set("file", page);
        form.set("model", model);
        const { questions: onPage } = await post<{ questions: Question[] }>("/api/read-problem", form, { signal: mine.signal });
        const image = await toProblemFile(page);
        return onPage.map((q) => ({ ...q, image }));
      }));
      const found = pages.flat();
      if (!found.length) throw new Error("Thầy không thấy câu hỏi toán nào trong tệp. Em chụp gần và rõ hơn nhé.");
      setQuestions(found);
      setPicked(0);
      setEditing(false);
      setStep("choose");
    } catch (e) {
      if (!mine.signal.aborted) setError((e as Error).message);
    }
    if (!mine.signal.aborted) setReading(false);
  }

  async function enter(given: LessonProblem, from: Step, id: string, first: { text: string; lead: string }, prepare?: () => void) {
    const mine = begin(), next = { grade, ...given };
    if (engine === "browser") unlockSpeech();
    tutor.reset();
    prepare?.();
    setReading(false);
    setError("");
    setBack(from);
    setSession(id);
    setSaved(false);
    setProblem(next);
    setSolving(false);
    setNoted(false);
    setStep("lesson");
    pending.current = !next.verified && !next.solution ? solve(next, mine.signal) : null;
    await tutor.open();
    if (!mine.signal.aborted) setOpening((o) => ({ n: o.n + 1, ...first }));
  }
  const start = (next: LessonProblem, from: Step, question = OPENING) => enter(next, from, crypto.randomUUID(), { text: question, lead: question === OPENING ? greeting(next.statement) : "Được, thầy trò mình xem chỗ này nhé." });
  const resume = (s: SessionRow) => enter(s.data.problem, "home", s.id, { text: "Em quay lại học tiếp bài này. Thầy nhắc lại ngắn gọn mình đang ở đâu nhé.", lead: "Chào em, mình học tiếp nhé." }, () => tutor.restore(s.data));

  const solveApi = (statement: string, level: Grade, image: ProblemFile | undefined, signal: AbortSignal) =>
    post<Solved>("/api/solve", { statement, model, grade: level, image: image ?? drawProblem(statement) }, { signal });

  /** Giải nháp và kiểm tra chạy ngầm để em không phải đợi; thầy dùng kết quả từ lượt nói kế tiếp. */
  async function solve(next: LessonProblem, signal: AbortSignal) {
    setSolving(true);
    try {
      const solved = await solveApi(next.statement, next.grade ?? grade, next.image, signal);
      if (!signal.aborted) setProblem({ ...next, ...solved });
    } catch (e) {
      if (!signal.aborted) console.warn("Không giải nháp được:", e);
    }
    if (!signal.aborted) setSolving(false);
  }

  /** Mở trang lời giải của một đề; `from` là nơi quay về. */
  async function explain(statement: string, image?: ProblemFile) {
    const mine = begin(), next: LessonProblem = { statement, solution: "", verified: false, image, grade };
    setProblem(next);
    setMarking(null);
    setNoted(false);
    setBusy("");
    setError("");
    setStep("solution");
    try {
      const solved = await solveApi(statement, grade, image, mine.signal);
      if (!mine.signal.aborted) setProblem({ ...next, ...solved });
    } catch (e) {
      if (!mine.signal.aborted) setError((e as Error).message);
    }
  }

  async function another() {
    const old = problem!;
    setBusy("similar");
    try {
      const { statement } = await post<{ statement: string }>("/api/similar", { statement: old.statement, model, grade, image: old.image ?? drawProblem(old.statement) });
      setQuestions([{ label: "Câu tương tự", statement, subject: "Toán", form: "" }]);
      setPicked(0);
      setStep("choose");
    } catch (e) { setError((e as Error).message); }
    setBusy("");
  }

  async function mark(work: ProblemFile) {
    const p = problem!;
    setBusy("grade");
    setMarking(null);
    try {
      setMarking(await post<Marking>("/api/grade", { statement: p.statement, solution: p.solution, model, grade, image: p.image ?? drawProblem(p.statement), work }));
    } catch (e) { setMarking({ marks: [], summary: (e as Error).message }); }
    setBusy("");
  }

  async function note() {
    const p = problem!;
    try {
      await post("/api/me", { student: studentId(), mistake: { statement: p.statement, solution: p.solution, check: p.check ?? (p.verified ? "ok" : "none") } });
      setNoted(true);
    } catch (e) { tutor.setNotice((e as Error).message); }
  }

  function openPaper(next: Paper, from: Paper | null = null) {
    setBefore(from);
    keepPaper(next);
    setStep("exam");
  }
  const seed = () => Math.floor(Math.random() * 2 ** 31);
  const drop = () => !paper || paper.done || paper.kind !== "exam" || confirm("Em đang có một đề thi chưa nộp. Bỏ đề đó để làm bài mới?");

  // Gửi lời mở đầu sau khi đề đã nằm trong state.
  useEffect(() => { if (opening.n) void tutor.ask(opening.text, { lead: opening.lead }); }, [opening.n]);

  // Lưu buổi học để em học tiếp được và thanh tra theo dõi được.
  const snapshot = useRef<() => object>(() => ({}));
  snapshot.current = () => {
    const { image: _, ...rest } = problem!;
    return { student: studentId(), name: studentName(), data: { problem: rest, chat, history: tutor.history(), board, phase, paused } };
  };
  const put = (id: string, extra: object = {}) => fetch(`/api/session/${id}`, { method: "PUT", headers: { "Content-Type": "application/json" }, body: JSON.stringify({ ...snapshot.current(), ...extra }) });
  const said = chat.some((c) => c.role === "assistant" && c.text);
  useEffect(() => {
    if (step !== "lesson" || !session || !said) return;
    const timer = setTimeout(() => { put(session).then((r) => { if (r.ok) setSaved(true); }).catch(() => {}); }, 600);
    return () => clearTimeout(timer);
  }, [step, session, said, chat, board, phase, paused, problem]);

  // Kênh trực tiếp với thanh tra.
  useEffect(() => {
    if (step !== "lesson" || !session || !saved) return;
    const url = `/api/session/${session}/live?student=${studentId()}`;
    const events = new EventSource(url);
    const peers = calls.current;
    const refresh = () => setOverheard([...peers.values()].some((p) => p.connectionState === "connected"));
    events.onmessage = async (e) => {
      const m = JSON.parse(e.data) as LiveMessage;
      if (m.type === "presence") {
        setInspectors(m.inspectors);
        if (!m.inspectors) { peers.forEach((p) => p.close()); peers.clear(); refresh(); }
      } else if (m.type === "note") tutorRef.current.addNote(m.text);
      else if (m.type === "pause") tutorRef.current.setPaused(m.on);
      else if (m.type === "answer") await peers.get(m.peer)?.setRemoteDescription({ type: "answer", sdp: m.sdp });
      else if (m.type === "listen") {
        const room = tutorRef.current.mix();
        if (!room) return;
        const pc = new RTCPeerConnection();
        peers.get(m.peer)?.close();
        peers.set(m.peer, pc);
        pc.onconnectionstatechange = refresh;
        room.getTracks().forEach((t) => pc.addTrack(t, room));
        await pc.setLocalDescription(await pc.createOffer());
        if (pc.iceGatheringState !== "complete") await new Promise<void>((done) => { pc.onicegatheringstatechange = () => { if (pc.iceGatheringState === "complete") done(); }; setTimeout(done, 1500); });
        await post(url, { type: "offer", peer: m.peer, sdp: pc.localDescription!.sdp }).catch(() => pc.close());
      }
    };
    return () => { events.close(); peers.forEach((p) => p.close()); peers.clear(); setInspectors(0); setOverheard(false); };
  }, [step, session, saved]);

  function leave() {
    job.current?.abort();
    const id = session, turns = chat.filter((c) => c.role === "user").length;
    if (said && id) {
      const card = problem!.image ?? drawProblem(problem!.statement);
      // Nhận xét cuối buổi chỉ có ích khi em đã nói gì đó ngoài lời mở đầu.
      void put(id, { ended: true }).then((r) => { if (r.ok && turns > 1) return post(`/api/session/${id}/summary`, { student: studentId(), model, image: card }); }).catch(() => {});
    }
    tutor.disconnect();
    tutor.reset();
    setSession("");
    setSolving(false);
    setStep(back);
  }

  function speakAs(id: SpeakerId) {
    setSpeaker(id);
    localStorage.setItem(SPEAKER_KEY, id);
  }

  async function preview() {
    if (engine === "browser") unlockSpeech();
    if (phase === "off" && !(await tutor.connect(false))) return;
    tutor.readAloud(PREVIEW);
  }

  const dialog = (
    <dialog ref={settings} className="sheet-dialog" aria-labelledby="settings-title">
      <form method="dialog">
        <h2 id="settings-title">Cài đặt</h2>
        <label>Giọng nói
          <select value={engine} onChange={(e) => { tutor.disconnect(); setEngine(e.target.value as EngineId); }}>{ENGINES.filter((x) => engines.includes(x.id)).map((x) => <option key={x.id} value={x.id}>{x.label}</option>)}</select>
        </label>
        <p>{ENGINES.find((x) => x.id === engine)!.privacy}</p>
        {engine === "local" && <label>Người đọc
          <select value={speaker} onChange={(e) => speakAs(e.target.value as SpeakerId)}>{SPEAKERS.filter((x) => mine || x.id !== MY_VOICE || speaker === MY_VOICE).map((x) => <option key={x.id} value={x.id}>{x.label}</option>)}</select>
        </label>}
        {engine === "local" && mayEnroll && <MyVoice exists={mine} onChange={(exists) => { setMine(exists); speakAs(exists ? MY_VOICE : SPEAKERS[0].id); }} />}
        {engine === "browser" && <p>Giọng thầy tùy theo máy của em. Muốn giọng nam tự nhiên thì mở trang này bằng Microsoft Edge trên máy tính.</p>}
        <button type="button" disabled={phase === "connecting" || phase === "thinking"} onClick={() => void preview()}>{phase === "connecting" ? "Đang mở giọng" : "Nghe thử"}</button>
        {step !== "lesson" && tutor.notice && <p className="alert" role="alert">{tutor.notice}</p>}
        <label>Gia sư
          <select value={model} disabled={!ready} onChange={(e) => setModel(e.target.value as ModelId)}>{MODELS.filter((m) => models.includes(m.id)).map((m) => <option key={m.id} value={m.id}>{m.label}</option>)}</select>
        </label>
        {model === "auto/chat:free" && <p>FreeAI chuyển đề, bài làm và lời em nói tới bên thứ ba, có bên dùng để huấn luyện AI. Đừng để lộ tên, trường, số điện thoại.</p>}
        <button className="solid">Xong</button>
      </form>
    </dialog>
  );
  const openSettings = () => {
    settings.current?.showModal();
    if (engine === "local") hasMyVoice().then(setMine).catch(() => {});
  };

  const due = me?.mistakes.filter((m) => m.due <= Date.now()).length ?? 0;
  const frame = (content: React.ReactNode, slim = false) => <Shell tab={step === "exam" ? "luyen-de" : step === "home" ? tab : "hom-nay"} due={due} slim={slim} onGo={go} onSettings={openSettings}>{content}{dialog}</Shell>;

  if (step === "lesson" && problem) {
    return frame(<Lesson tutor={tutor} problem={problem} solving={solving} canCutIn={engine !== "browser"} inspectors={inspectors} overheard={overheard} onLeave={leave} saved={noted} onSave={() => void note()} />, true);
  }

  if (step === "solution" && problem) {
    const { image, statement } = problem;
    return frame(<SolutionView statement={statement} solution={problem.steps ?? null} check={problem.check ?? "none"} error={error} saved={noted} busy={busy} marking={marking}
      onBack={() => { job.current?.abort(); setError(""); setStep(questions.length ? "choose" : "home"); }} onRetry={() => void explain(statement, image)}
      onLearn={() => void start(problem, "solution")}
      onAsk={(x, n) => void start({ ...problem, background: `Em đang đọc lời giải và dừng ở bước ${n}: "${x.title}". Nội dung bước: ${x.why} ${x.work}. Giải thích đúng bước này trước.`.slice(0, 3900) }, "solution", `Em chưa hiểu bước ${n}, "${x.title}". Thầy giải thích giúp em.`)}
      onAskMark={(line, why) => void start({ ...problem, background: `Thầy vừa chấm bài em. Dòng "${line}" chưa đúng: ${why}. Giúp em tự tìm ra lỗi ở dòng này.`.slice(0, 3900) }, "solution", `Dòng này của em sai ở đâu vậy thầy: ${line}`)}
      onSimilar={() => void another()} onSave={() => void note()} onGrade={(work) => void mark(work)} />);
  }

  if (step === "exam" && paper) {
    return frame(<Exam key={paper.startedAt} paper={paper} onChange={keepPaper}
      onExit={() => { if (before) { keepPaper(before); setBefore(null); } else setStep("home"); }}
      onDone={(attempts) => void post("/api/me", { student: studentId(), attempts }).catch(() => {})}
      onSimilar={(ref) => openPaper(newPaper("similar", paper.exam, [similar(ref)]), before ?? paper)}
      onTeach={(lesson) => void start({ ...lesson, grade: EXAMS[paper.exam].grade }, "exam")} />);
  }

  if (step === "choose") {
    const q = questions[picked], maths = /toán/i.test(q.subject), statement = q.statement.trim().slice(0, MAX_STATEMENT);
    return frame(
      <main className="page">
        <Head title={questions.length > 1 ? "Em cần giúp câu nào?" : "Thầy đọc đề thế này đúng chưa?"} onBack={() => setStep("home")} back="Gửi đề khác" />
        <section className="card">
        {questions.length > 1 && <div className="labels">{questions.map((x, i) => <button key={i} aria-pressed={i === picked} onClick={() => { setPicked(i); setEditing(false); }}>{x.label}{x.form && <small>{x.form}</small>}</button>)}</div>}
        <div>{(q.form || !maths) && <p className="part">{maths ? q.form : `${q.subject}${q.form ? `, ${q.form}` : ""}`}</p>}<p className="question"><MathText>{q.statement}</MathText></p></div>
        {!maths && <p className="alert">Câu này là môn {q.subject}. Thầy mới dạy được môn Toán nên chưa giúp em câu này được.</p>}
        {editing && <label className="edit">Sửa đề. Công thức nằm giữa hai dấu $
          <textarea rows={6} maxLength={MAX_STATEMENT} value={q.statement} onChange={(e) => setQuestions((all) => all.map((x, i) => (i === picked ? { ...x, statement: e.target.value } : x)))} /></label>}
        <div className="steps">
          <button className="solid" disabled={!statement || !maths} onClick={() => void start({ statement, solution: "", verified: false, image: q.image }, "choose")}>Vào học với thầy</button>
          <button disabled={!statement || !maths} onClick={() => void explain(statement, q.image)}>Xem lời giải từng bước</button>
          <button onClick={() => setEditing((x) => !x)}>{editing ? "Xong phần sửa" : "Sửa đề"}</button>
          <label className="level">Em học lớp<select value={grade} onChange={(e) => { const g = Number(e.target.value) as Grade; setGrade(g); saveGrade(g); }}>{GRADES.map((g) => <option key={g} value={g}>{g}</option>)}</select></label>
        </div>
        </section>
      </main>
    );
  }

  return frame(<Home tab={tab} me={me} reload={reload} onGo={go} ready={ready} reading={reading} error={error} unfinished={paper && !paper.done ? (paper.kind === "exam" ? `Đề ${EXAMS[paper.exam].label}, đồng hồ vẫn chạy.` : `${paper.refs.length} câu.`) : ""}
        onFile={(f) => void read(f)} onCancel={() => { job.current?.abort(); setReading(false); }}
        onType={(statement) => { setQuestions([{ label: "Đề của em", statement, subject: "Toán", form: "" }]); setPicked(0); setEditing(false); setStep("choose"); }}
        onStart={(x) => void start(x, "home")} onResume={(x) => void resume(x)}
        onExam={(kind: ExamKind) => { if (drop()) openPaper(newPaper("exam", kind, examRefs(kind, seed()))); }}
        onPlacement={(kind: ExamKind) => { if (drop()) openPaper(newPaper("placement", kind, placementRefs(kind, seed()))); }}
        onPractice={(kind: ExamKind, topics: Topic[]) => { if (drop()) openPaper(newPaper("practice", kind, practiceRefs(kind, seed(), topics))); }}
        onReview={(kind: ExamKind, due: Mistake[]) => { if (drop()) openPaper(newPaper("review", kind, due.flatMap((m) => (m.source.kind === "bank" ? [similar(m.source)] : [])).slice(0, 10))); }}
        onTopic={(kind: ExamKind, topic: Topic) => void start({ ...toLesson(makeQuestion(practiceRefs(kind, seed(), [topic], 1)[0]), undefined, `Em muốn học lại chủ đề "${topic}" từ đầu; đề trên chỉ là ví dụ để dẫn dắt. Hỏi em một câu ngắn xem em nhớ gì về chủ đề, giảng ý chính bằng hình hoặc ví dụ dễ hiểu, rồi mới cùng em làm ví dụ.`), grade: EXAMS[kind].grade }, "home", `Thầy dạy lại cho em phần ${topic.toLowerCase()} với.`)}
        onContinuePaper={() => setStep("exam")} />);
}
