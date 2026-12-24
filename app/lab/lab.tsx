"use client";

import { useEffect, useRef, useState } from "react";
import { PROBLEMS } from "../../lib/problems";
import { addResult, percentile, rate, REGIONS, TARGET_MS, TARGET_RATE, turnTimes, type Region, type Result } from "../../lib/results";
import { MODELS, type ModelId } from "../../lib/tutor";
import { useTutor, type Phase } from "../../lib/use-tutor";
import { ENGINES, type EngineId } from "../../lib/voice";
import { MathText } from "../ui/math";

type Mode = "speak" | "listen" | "talk";

const STORE = "teacher-lab-v1";
const PHASES: Record<Phase, string> = { off: "Micro đang tắt", connecting: "Đang kết nối", ready: "Đang nghe", thinking: "Gia sư đang nghĩ", speaking: "Gia sư đang nói" };
const MODES: { id: Mode; label: string }[] = [
  { id: "speak", label: "1. Máy đọc đề" },
  { id: "listen", label: "2. Em đọc đề" },
  { id: "talk", label: "3. Học với gia sư" },
];
const seconds = (ms: number | null) => (ms === null ? "–" : `${(ms / 1000).toLocaleString("vi-VN", { minimumFractionDigits: 1, maximumFractionDigits: 1 })} giây`);

export function Lab() {
  const [problemId, setProblemId] = useState(1);
  const [engine, setEngine] = useState<EngineId>("local");
  const [model, setModel] = useState<ModelId>("auto/chat:free");
  const [region, setRegion] = useState<Region>("Bắc");
  const [tester, setTester] = useState("");
  const [mode, setMode] = useState<Mode>("speak");
  const [dictated, setDictated] = useState("");
  const [results, setResults] = useState<Result[]>([]);

  const problem = PROBLEMS.find((p) => p.id === problemId)!;
  const current = useRef({ problemId, engine, model, region, tester });
  current.current = { problemId, engine, model, region, tester };
  const { phase, notice, setNotice, partial, chat, connect, disconnect, interrupt, reset, ask, readAloud } = useTutor({
    engine, model, problem: { statement: problem.statement, solution: problem.answer, verified: true },
    onHeard(text) {
      if (mode === "listen") setDictated((d) => `${d} ${text}`.trim());
      return mode !== "talk";
    },
    onTiming: (timing) => record({ kind: "turn", model: current.current.model, ...timing }),
  });

  useEffect(() => {
    try { setResults(JSON.parse(localStorage.getItem(STORE) ?? "[]")); } catch { setNotice("Không đọc được kết quả đã lưu trên máy này."); }
  }, []);

  function record(data: { kind: "speak"; ok: boolean } | { kind: "listen"; ok: boolean; transcript: string } | Omit<Extract<Result, { kind: "turn" }>, "at" | "problemId" | "engine" | "tester" | "region">) {
    const c = current.current;
    const row = { ...data, at: new Date().toISOString(), problemId: c.problemId, engine: c.engine, tester: c.tester.trim(), region: c.region } as Result;
    setResults((all) => {
      const next = addResult(all, row);
      localStorage.setItem(STORE, JSON.stringify(next));
      return next;
    });
  }

  function choose(change: () => void) { reset(); setDictated(""); change(); }

  function download() {
    const url = URL.createObjectURL(new Blob([JSON.stringify(results, null, 2)], { type: "application/json" }));
    const a = Object.assign(document.createElement("a"), { href: url, download: "ket-qua-thu-giong.json" });
    a.click();
    URL.revokeObjectURL(url);
  }

  const live = phase !== "off" && phase !== "connecting";
  const verdict = (kind: "speak" | "listen", id: number) =>
    results.findLast((r) => r.kind === kind && r.engine === engine && r.problemId === id && r.tester === tester.trim() && r.region === region) as Extract<Result, { ok: boolean }> | undefined;
  const grade = (kind: "speak" | "listen", ok: boolean) => record(kind === "speak" ? { kind, ok } : { kind, ok, transcript: dictated });

  const graded = mode === "talk" ? undefined : verdict(mode, problemId);
  const Verdict = ({ kind, disabled, question }: { kind: "speak" | "listen"; disabled: boolean; question: string }) => (
    <fieldset className="verdict" disabled={disabled}>
      <legend>{question}</legend>
      <button aria-pressed={graded?.ok === true} onClick={() => grade(kind, true)}>Đúng</button>
      <button aria-pressed={graded?.ok === false} onClick={() => grade(kind, false)}>Sai</button>
    </fieldset>
  );

  return (
    <main className="lab">
      <header>
        <h1>Phòng thử giọng</h1>
        <div className="settings">
          <label>Giọng<select value={engine} onChange={(e) => { disconnect(); choose(() => setEngine(e.target.value as EngineId)); }}>{ENGINES.map((x) => <option key={x.id} value={x.id}>{x.label}</option>)}</select></label>
          <label>Gia sư<select value={model} onChange={(e) => choose(() => setModel(e.target.value as ModelId))}>{MODELS.map((x) => <option key={x.id} value={x.id}>{x.label}</option>)}</select></label>
          <label>Người thử<input value={tester} onChange={(e) => setTester(e.target.value)} placeholder="Tên gọi tắt" maxLength={30} /></label>
          <label>Giọng miền<select value={region} onChange={(e) => setRegion(e.target.value as Region)}>{REGIONS.map((x) => <option key={x}>{x}</option>)}</select></label>
        </div>
      </header>

      <div className="layout">
        <nav aria-label="20 câu thử">
          {PROBLEMS.map((p) => {
            const marks = [verdict("speak", p.id), verdict("listen", p.id)];
            const state = marks.some((m) => m?.ok === false) ? "bad" : marks.every((m) => m?.ok) ? "good" : "";
            return <button key={p.id} className={state} aria-current={p.id === problemId} aria-label={`Câu ${p.id}, ${p.topic}${state === "good" ? ", đạt" : state === "bad" ? ", có lỗi" : ""}`} onClick={() => choose(() => setProblemId(p.id))}><b>{p.id}</b><span>{p.topic}</span></button>;
          })}
        </nav>

        <section className="lesson">
          <div className="board">
            <p className="statement"><MathText>{problem.statement}</MathText></p>
            {mode === "talk" && chat.length > 0 && (
              <div className="chat" aria-live="off">
                {chat.slice(-4).map((c, i) => <p key={chat.length - i} className={c.role}><MathText>{c.text || "…"}</MathText></p>)}
              </div>
            )}
            {mode === "listen" && <p className="heard">{dictated || (live ? "Đọc to đề bài phía trên. Chữ máy nghe được sẽ hiện ở đây." : "Bật micro rồi đọc to đề bài.")}</p>}
            {partial && <p className="partial">{partial}</p>}
          </div>

          <div className="tabs">{MODES.map((m) => <button key={m.id} aria-pressed={mode === m.id} onClick={() => choose(() => setMode(m.id))}>{m.label}</button>)}</div>

          <div className="controls">
            <button className="primary" disabled={phase === "connecting"} onClick={() => (live ? disconnect() : void connect())}>{live ? "Tắt micro" : "Bật micro"}</button>
            <span className={`phase ${phase}`} role="status">{PHASES[phase]}</span>
            {mode === "speak" && <><button disabled={!live} onClick={() => readAloud(problem.statement)}>Nghe đọc đề</button><Verdict kind="speak" disabled={!live} question="Nghe có đúng đề không?" /></>}
            {mode === "listen" && <><button disabled={!dictated} onClick={() => setDictated("")}>Đọc lại</button><Verdict kind="listen" disabled={!dictated} question="Máy nghe đúng ý không?" /></>}
            {mode === "talk" && <><button disabled={!live || phase !== "ready"} onClick={() => void ask("Thầy giảng bài này cho em với.")}>Nhờ thầy giảng</button><button disabled={phase !== "speaking" && phase !== "thinking"} onClick={interrupt}>Ngắt lời</button></>}
          </div>
          {notice && <p className="notice" role="alert">{notice}</p>}
          <p className="privacy">{ENGINES.find((x) => x.id === engine)!.privacy} Trang này không lưu âm thanh. Người thử dưới 18 tuổi cần phụ huynh đồng ý.</p>
          {model === "auto/chat:free" && <p className="notice">FreeAI chuyển lời em nói tới bên thứ ba, có bên dùng để huấn luyện AI. Chỉ người lớn thử, và đừng nói thông tin cá nhân.</p>}
        </section>
      </div>

      <section className="report">
        <div className="report-head"><h2>Kết quả</h2><button disabled={!results.length} onClick={download}>Tải kết quả</button></div>
        <p>Đạt khi máy đọc và nghe đúng từ {TARGET_RATE * 100}% số lượt, và một nửa số lượt trả lời bắt đầu trong {seconds(TARGET_MS)}.</p>
        <div className="scroll"><table>
          <thead><tr><th>Giọng</th><th>Máy đọc đúng</th>{REGIONS.map((r) => <th key={r}>Nghe đúng, {r}</th>)}</tr></thead>
          <tbody>{ENGINES.map((x) => <tr key={x.id}><th>{x.label}</th><Rate {...rate(results, "speak", x.id)} />{REGIONS.map((r) => <Rate key={r} {...rate(results, "listen", x.id, r)} />)}</tr>)}</tbody>
        </table></div>
        <div className="scroll"><table>
          <thead><tr><th>Độ trễ</th><th>Số lượt</th><th>Biết em nói xong</th><th>Nghĩ ra câu đầu</th><th>Phát ra tiếng</th><th>Tổng, thường gặp</th><th>Tổng, 1/10 chậm nhất</th></tr></thead>
          <tbody>{ENGINES.flatMap((x) => MODELS.map((m) => {
            const rows = turnTimes(results, x.id, m.id);
            if (!rows.length) return null;
            const mid = percentile(rows.map((r) => r.totalMs), 0.5);
            return <tr key={x.id + m.id}><th>{x.label}, {m.label}</th><td>{rows.length}</td><td>{seconds(percentile(rows.map((r) => r.heardMs), 0.5))}</td><td>{seconds(percentile(rows.map((r) => r.sentenceMs), 0.5))}</td><td>{seconds(percentile(rows.map((r) => r.voiceMs), 0.5))}</td><td className={mid! <= TARGET_MS ? "pass" : "fail"}>{seconds(mid)}</td><td>{seconds(percentile(rows.map((r) => r.totalMs), 0.9))}</td></tr>;
          }))}
          {!results.some((r) => r.kind === "turn") && <tr><td colSpan={7}>Chưa có lượt nào. Bật micro, chọn “Học với gia sư” rồi nói một câu.</td></tr>}</tbody>
        </table></div>
        <p className="privacy">Với giọng có sẵn trong Chrome, lúc nói xong chỉ là ước lượng nên số đo thường thấp hơn thực tế.</p>
      </section>
    </main>
  );
}

function Rate({ ok, total }: { ok: number; total: number }) {
  return <td className={!total ? "" : ok / total >= TARGET_RATE ? "pass" : "fail"}>{total ? `${ok}/${total}` : "–"}</td>;
}
