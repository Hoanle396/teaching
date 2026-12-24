"use client";

import { useEffect, useRef, useState } from "react";
import type { LessonProblem, ProblemFile } from "../../lib/tutor";
import type { useTutor } from "../../lib/use-tutor";
import { BoardItems } from "./board";
import { BackIcon, BookIcon, MicIcon, SoundIcon, StopIcon } from "./icons";
import { MathText } from "./math";
import { Steps } from "./solution";
import { Notebook } from "./notebook";
import { Teacher } from "./teacher";

const REPLIES = ["Em chưa hiểu", "Gợi ý thêm cho em", "Vẽ hình cho em xem", "Chỉ em bấm máy Casio", "Cho em bài tương tự"];
const CHECKS = {
  verified: "Đáp án đã kiểm chứng",
  ok: "Máy tính đã kiểm tra lại các phép tính chính",
  mismatch: "Máy tính ra kết quả khác với thầy. Em nhớ so với đáp án của trường",
  none: "Bài do AI giải, chưa kiểm tra được. Em nhớ so với đáp án của trường",
  waiting: "Đang giải nháp và kiểm tra",
};

type Props = {
  tutor: ReturnType<typeof useTutor>;
  problem: LessonProblem;
  solving: boolean;
  canCutIn: boolean;
  inspectors: number;
  overheard: boolean;
  saved: boolean;
  onSave(): void;
  onLeave(): void;
};

export function Lesson({ tutor, problem, solving, canCutIn, inspectors, overheard, saved, onSave, onLeave }: Props) {
  const { phase, chat, board, now, partial, micOn, soundOn, paused, tempo, fast } = tutor;
  const [message, setMessage] = useState("");
  const [open, setOpen] = useState(false);
  const [captions, setCaptions] = useState(true);
  const surface = useRef<HTMLElement>(null);
  const transcript = useRef<HTMLDialogElement>(null);
  const answer = useRef<HTMLDialogElement>(null);

  const shown = board.filter((b) => b.at <= now.tag).length;
  useEffect(() => {
    const calm = matchMedia("(prefers-reduced-motion: reduce)").matches;
    surface.current?.scrollTo({ top: surface.current.scrollHeight, behavior: calm ? "auto" : "smooth" });
  }, [shown, open]);

  const send = (text: string) => { if (text.trim()) { setMessage(""); void tutor.ask(text.trim()); } };
  function handIn(work: ProblemFile) { void tutor.ask("Em nộp bài làm trong vở, thầy xem từng dòng giúp em.", { work }); }

  const waiting = chat.at(-1)?.role === "assistant" && chat.at(-1)?.text === "";
  const hint = paused ? "Thanh tra đang tạm dừng buổi học"
    : phase === "connecting" ? "Thầy đang vào lớp"
    : phase === "speaking" && waiting ? "Em nghe đề trong lúc thầy nghĩ"
    : waiting ? "Thầy đang nghĩ"
    : phase === "speaking" ? (!micOn ? "Thầy đang nói" : canCutIn ? "Em cứ nói chen vào" : "Bấm Dừng nếu em muốn hỏi")
    : phase === "ready" && micOn ? "Thầy đang nghe em" : "Bật mic hoặc gõ cho thầy";
  const check = problem.verified ? "verified" : solving ? "waiting" : problem.check ?? "none";

  return (
    <div className={open ? "class with-book" : "class"}>
      <header className="bar">
        <button className="back" onClick={onLeave} aria-label="Ra khỏi lớp" title="Ra khỏi lớp"><BackIcon /></button><h1>Lớp học</h1>
        {inspectors > 0 && <p className="watched">{overheard ? "Thanh tra đang dự giờ và nghe" : "Thanh tra đang dự giờ"}</p>}
        <span />
        {problem.steps && <button onClick={() => answer.current?.showModal()}>Lời giải</button>}
        {!problem.background && <button disabled={saved} onClick={onSave}>{saved ? "Đã lưu" : "Lưu vào sổ"}</button>}
        <button onClick={() => transcript.current?.showModal()}>Lời thầy</button>
      </header>

      <main className="board" ref={surface}>
        <div className="given"><MathText>{problem.statement}</MathText><small className={check}>{CHECKS[check]}</small></div>
        <BoardItems items={board} tag={now.tag} onAsk={(tex) => send(`Chỗ này sao ra được vậy thầy: $${tex}$?`)} />
        {waiting && <p className="thinking" role="status">Thầy đang nghĩ<i /><i /><i /></p>}
      </main>

      <Notebook hidden={!open} busy={waiting || paused} onSubmit={handIn} onClose={() => setOpen(false)} />

      <footer className="desk">
        <Teacher phase={phase} listening={micOn && phase === "ready"} level={tutor.level} />
        <div className="speech">
          {partial ? <p className="mine">{partial}</p> : captions && now.sentence && <p><MathText>{now.sentence}</MathText></p>}
          <p className="hint" role="status">{hint}<button onClick={() => setCaptions((c) => !c)}>{captions ? "Tắt phụ đề" : "Bật phụ đề"}</button></p>
        </div>
        <div className="controls">
          <button className="switch mic" aria-pressed={micOn} disabled={phase === "connecting"} onClick={() => void tutor.toggleMic()}><MicIcon on={micOn} />{micOn ? "Mic bật" : "Mic tắt"}</button>
          <button className="switch" aria-pressed={soundOn} onClick={tutor.toggleSound}><SoundIcon on={soundOn} />{soundOn ? "Loa bật" : "Loa tắt"}</button>
          <button className="switch" aria-pressed={tempo > 1} title="Đổi tốc độ nói của thầy" onClick={tutor.nextTempo}><b>{tempo.toLocaleString("vi-VN")}×</b>Tốc độ</button>
          <button className="switch" aria-pressed={open} onClick={() => setOpen((o) => !o)}><BookIcon />Vở của em</button>
          <button className="switch stop" disabled={phase !== "speaking" && phase !== "thinking"} onClick={tutor.interrupt}><StopIcon />Dừng</button>
        </div>
        {tutor.notice && <p className="alert" role="alert">{tutor.notice}</p>}
        <div className="asks">
          <div><button aria-pressed={fast} disabled={paused} onClick={tutor.toggleFast}>{fast ? "Đang dạy nhanh" : "Dạy nhanh hơn"}</button>{REPLIES.map((r) => <button key={r} disabled={paused} onClick={() => send(r)}>{r}</button>)}</div>
          <form onSubmit={(e) => { e.preventDefault(); send(message); }}>
            <input value={message} onChange={(e) => setMessage(e.target.value)} placeholder="Gõ cho thầy" aria-label="Gõ cho thầy" maxLength={1000} />
            <button className="solid" disabled={!message.trim() || paused}>Gửi</button>
          </form>
        </div>
      </footer>

      <dialog ref={answer} className="sheet-dialog wide" aria-label="Lời giải từng bước">
        {problem.steps && <Steps solution={problem.steps} check={problem.check ?? "none"} onAsk={(s, n) => { answer.current?.close(); send(`Em hỏi bước ${n} trong lời giải, "${s.title}". Sao lại làm vậy thầy?`); }} />}
        <form method="dialog"><button>Đóng</button></form>
      </dialog>

      <dialog ref={transcript} className="sheet-dialog" aria-label="Lời thầy và em">
        <div className="talk">{chat.map((c, i) => c.text && <p key={i} className={c.role}><MathText>{c.text}</MathText></p>)}{!chat.length && <p>Buổi học chưa bắt đầu.</p>}</div>
        <form method="dialog"><button className="solid">Đóng</button></form>
      </dialog>
    </div>
  );
}
