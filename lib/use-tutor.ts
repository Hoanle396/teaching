"use client";

import { useEffect, useRef, useState } from "react";
import { BeatSplitter, formulasIn, spokenOnly, type Beat, type BoardItem } from "./board";
import { drawProblem } from "./problem-file";
import { toSpeech } from "./spoken-math";
import { MODELS, normalizeMath, type ChatTurn, type LessonProblem, type ModelId, type ProblemFile, type TutorEvent } from "./tutor";
import { isNod, openVoice, SPEAKERS, type EngineId, type SpeakerId, type Voice } from "./voice";

export type Phase = "off" | "connecting" | "ready" | "thinking" | "speaking";
export type TurnTiming = { servedBy?: string; heardMs: number; sentenceMs: number; voiceMs: number; totalMs: number };
/** Một nét trên bảng, hiện ra khi thầy bắt đầu nói câu số `at`. */
export type Placed = { id: number; at: number; item: BoardItem };
export type Lesson = { chat: ChatTurn[]; history: ChatTurn[]; board: Placed[] };
type Turn = { abort: AbortController; speechEndedAt: number; heardAt: number; sentenceAt: number; reply: string; servedBy?: string; measured: boolean };
type AskOptions = {
  speechEndedAt?: number;
  /** Câu đọc ngay trong lúc chờ gia sư nghĩ. */
  lead?: string;
  /** Ảnh bài em vừa nộp. */
  work?: ProblemFile;
};
type Options = {
  engine: EngineId;
  model: ModelId;
  problem: LessonProblem | null;
  speaker?: SpeakerId;
  /** Nhận lời em nói thay cho gia sư; trả về true nếu đã xử lý. */
  onHeard?(text: string): boolean;
  onTiming?(timing: TurnTiming): void;
  /** Lời giải nháp đang được kiểm tra; các lượt sau lượt mở đầu đợi nó để thầy không nói kết quả chưa kiểm. */
  pending?: { current: Promise<unknown> | null };
};
const TEMPOS = [1, 1.25, 1.5], TEMPO_KEY = "teacher-tempo", FAST_KEY = "teacher-fast";
const PATIENCE_MS = 12_000;

/** Một buổi nói chuyện với gia sư: micro, hỏi đáp, viết bảng, ngắt lời. Không có micro thì vẫn gõ chữ được. */
export function useTutor(options: Options) {
  const [phase, setPhase] = useState<Phase>("off");
  const [notice, setNotice] = useState("");
  const [partial, setPartial] = useState("");
  const [chat, setChat] = useState<ChatTurn[]>([]);
  const [board, setBoard] = useState<Placed[]>([]);
  const [now, setNow] = useState({ tag: 0, sentence: "" });
  const [micOn, setMicOn] = useState(false);
  const [soundOn, setSoundOn] = useState(true);
  const [tempo, setTempo] = useState(1);
  const [fast, setFast] = useState(false);
  const [paused, setPausedState] = useState(false);

  const voice = useRef<Voice | null>(null);
  const attempt = useRef(0);
  const turn = useRef<Turn | null>(null);
  const history = useRef<ChatTurn[]>([]);
  const speaking = useRef(false);
  const cutIn = useRef(false);
  const nextTag = useRef(1);
  const sentences = useRef(new Map<number, string>());
  const notes = useRef<string[]>([]);
  const pausedRef = useRef(false);
  // Lựa chọn của em được giữ khi đổi bài hay nối lại.
  const wanted = useRef({ mic: true, sound: true, tempo: 1, fast: false });
  // Các callback của giọng nói sống lâu hơn một lần render nên đọc lựa chọn hiện tại qua ref.
  const current = useRef(options);
  current.current = options;

  useEffect(() => () => { attempt.current++; turn.current?.abort.abort(); voice.current?.close(); }, []);

  const rest = () => setPhase(voice.current ? "ready" : "off");
  const reach = (tag: number) => setNow((n) => (tag > n.tag ? { tag, sentence: sentences.current.get(tag) ?? n.sentence } : n));
  const reachAll = () => reach(nextTag.current - 1);

  /** Dừng lượt đang chạy; phần gia sư đã viết vẫn nằm trong lịch sử và trên bảng. */
  function interrupt() {
    const t = turn.current;
    if (t || speaking.current) cutIn.current = true;
    if (t) {
      t.abort.abort();
      if (t.reply.trim()) history.current.push({ role: "assistant", text: t.reply.trim() });
      turn.current = null;
      setChat((c) => (c.at(-1)?.text === "" ? c.slice(0, -1) : c));
    }
    voice.current?.cancelSpeech();
    speaking.current = false;
    reachAll();
    if (t || voice.current) rest();
  }

  function reset() {
    interrupt();
    cutIn.current = false;
    history.current = [];
    notes.current = [];
    setPaused(false);
    setChat([]);
    setBoard([]);
    setPartial("");
    setNotice("");
  }

  /** Mở lại một buổi học dở với bảng và lời thoại cũ. */
  function restore(lesson: Lesson) {
    history.current = lesson.history;
    setChat(lesson.chat);
    setBoard(lesson.board.map((b, i) => ({ ...b, id: -1 - i, at: 0 })));
  }

  function disconnect() {
    attempt.current++;
    interrupt();
    voice.current?.close();
    voice.current = null;
    setMicOn(false);
    setPhase("off");
    setPartial("");
  }

  /** Mở giọng nói; mic lỗi thì thầy vẫn nói và em vẫn gõ được. */
  async function connect(withMic = wanted.current.mic): Promise<boolean> {
    const mine = ++attempt.current;
    setNotice("");
    setPhase("connecting");
    try {
      const v = await openVoice(current.current.engine, {
        speaker: () => current.current.speaker ?? SPEAKERS[0].id,
        onPartial(text) {
          setPartial(text);
          // Một tiếng "ừ" hay tiếng động ngắn chưa phải ngắt lời.
          if (speaking.current && voice.current?.canBargeIn && text.split(/\s+/).length >= 2 && !isNod(text)) interrupt();
        },
        onUtterance(text, speechEndedAt) {
          setPartial("");
          if (current.current.onHeard?.(text)) return;
          // Em "dạ" lúc thầy đang nghĩ hay đang giảng mà cũng mở lượt mới thì thầy bị cắt ngang và phải giảng lại.
          if ((turn.current || speaking.current) && isNod(text)) return;
          void ask(text, { speechEndedAt });
        },
        onSentence: reach,
        onAudioStart(at) {
          speaking.current = true;
          setPhase("speaking");
          const t = turn.current;
          if (t && !t.measured && t.speechEndedAt) {
            t.measured = true;
            current.current.onTiming?.({ servedBy: t.servedBy, heardMs: t.heardAt - t.speechEndedAt, sentenceMs: t.sentenceAt - t.heardAt, voiceMs: at - t.sentenceAt, totalMs: at - t.speechEndedAt });
          }
        },
        onAudioEnd() {
          speaking.current = false;
          turn.current = null;
          reachAll();
          rest();
        },
        onWarning: setNotice,
        onFatal(message) { disconnect(); setNotice(message); },
      });
      if (mine !== attempt.current) { v.close(); return false; }
      voice.current = v;
      v.setSound(wanted.current.sound);
      v.setTempo(wanted.current.tempo);
      setPhase("ready");
      if (withMic) await setMic(true);
      return mine === attempt.current;
    } catch (error) {
      if (mine !== attempt.current) return false;
      setPhase("off");
      setNotice(error instanceof Error ? error.message : "Không bật được giọng nói.");
      return false;
    }
  }

  async function setMic(on: boolean) {
    const v = voice.current;
    if (!v) return;
    setNotice("");
    setMicOn(on);
    if (!on) setPartial("");
    try {
      await v.setMic(on);
    } catch (error) {
      if (v !== voice.current) return;
      setMicOn(false);
      setNotice((error as Error).message);
    }
  }

  async function toggleMic() {
    wanted.current.mic = !micOn;
    if (voice.current) await setMic(!micOn); else await connect(true);
  }

  // Nhịp học là thói quen của em nên nhớ cho các buổi sau.
  useEffect(() => {
    const saved = Number(localStorage.getItem(TEMPO_KEY));
    if (TEMPOS.includes(saved)) { wanted.current.tempo = saved; setTempo(saved); }
    wanted.current.fast = localStorage.getItem(FAST_KEY) === "1";
    setFast(wanted.current.fast);
  }, []);
  function nextTempo() {
    const next = TEMPOS[(TEMPOS.indexOf(wanted.current.tempo) + 1) % TEMPOS.length];
    wanted.current.tempo = next;
    setTempo(next);
    localStorage.setItem(TEMPO_KEY, String(next));
    voice.current?.setTempo(next);
  }
  function toggleFast() {
    const next = (wanted.current.fast = !wanted.current.fast);
    setFast(next);
    localStorage.setItem(FAST_KEY, next ? "1" : "0");
    if (chat.length) void ask(next ? "Em muốn học nhanh hơn, thầy đi thẳng vào ý chính nhé." : "Thầy giảng kỹ lại như bình thường nhé.");
  }

  function toggleSound() {
    wanted.current.sound = !soundOn;
    setSoundOn(!soundOn);
    voice.current?.setSound(!soundOn);
  }

  /** Sẵn sàng cho bài mới, dù giọng nói đã mở từ trước hay chưa. */
  async function open() {
    if (voice.current) await setMic(wanted.current.mic); else await connect();
  }

  function setPaused(on: boolean) {
    pausedRef.current = on;
    setPausedState(on);
    if (on) interrupt();
  }

  function say(source: string) {
    const sentence = normalizeMath(source);
    const tag = nextTag.current++;
    sentences.current.set(tag, sentence);
    const { text, unknown } = toSpeech(sentence);
    if (unknown.length) console.warn("Chưa biết đọc ký hiệu:", unknown.join(" "));
    if (voice.current && text) voice.current.speak(text, tag); else reach(tag);
    return tag;
  }

  async function ask(text: string, { speechEndedAt = 0, lead = "", work }: AskOptions = {}) {
    const problem = current.current.problem;
    if (!problem || pausedRef.current) return;
    const heardAt = performance.now();
    interrupt();
    history.current.push({ role: "user", text: cutIn.current && history.current.at(-1)?.role === "assistant" ? `(Em ngắt lời thầy.) ${text}` : text });
    cutIn.current = false;
    const t: Turn = { abort: new AbortController(), speechEndedAt, heardAt, sentenceAt: 0, reply: "", measured: false };
    turn.current = t;
    setChat((c) => [...c, { role: "user", text }, { role: "assistant", text: "" }]);
    setNotice("");
    setPhase("thinking");
    // Soniox đóng luồng đọc nếu đợi chữ quá vài giây, nên không đọc trước được.
    if (lead && current.current.engine !== "soniox") {
      // Đọc từng câu, để máy chủ chậm vẫn chào được ngay thay vì đợi gom cả đề bài.
      const opening = new BeatSplitter();
      for (const beat of [...opening.push(lead), ...opening.flush()]) if ("say" in beat) say(beat.say);
    }

    if (history.current.length > 1 && current.current.pending?.current) {
      await Promise.race([current.current.pending.current, new Promise((r) => setTimeout(r, PATIENCE_MS))]);
      // Nhường một nhịp để đề kèm lời giải mới kịp vào state.
      await new Promise((r) => setTimeout(r));
      if (turn.current !== t) return;
    }
    const lesson = current.current.problem ?? problem;
    const needsImage = MODELS.find((m) => m.id === current.current.model)!.provider === "freeai";
    const image = lesson.image ?? (needsImage ? drawProblem(lesson.statement) : undefined);
    const splitter = new BeatSplitter();
    const said: [number, string][] = [];
    let drew = false;
    const place = (at: number, items: BoardItem[]) => setBoard((b) => {
      const last = b.findLast((p) => p.item.kind === "write")?.item;
      const fresh = items.filter((i) => !(i.kind === "write" && last?.kind === "write" && last.tex === i.tex));
      return [...b, ...fresh.map((item, k) => ({ id: (b.at(-1)?.id ?? 0) + 1 + k, at, item }))].map((p, i) => (p.id < 0 ? p : { ...p, id: i }));
    });
    const perform = (beats: Beat[]) => {
      for (const beat of beats) {
        if ("draw" in beat) { drew = true; place(nextTag.current, [beat.draw]); continue; }
        t.sentenceAt ||= performance.now();
        said.push([say(beat.say), beat.say]);
      }
    };
    let failure = "";
    try {
      const res = await fetch("/api/tutor", {
        method: "POST", signal: t.abort.signal, headers: { "Content-Type": "application/json" },
        body: JSON.stringify({ problem: { ...lesson, image }, model: current.current.model, messages: history.current, work, notes: notes.current, fast: wanted.current.fast }),
      });
      if (!res.ok || !res.body) throw new Error((await res.json().catch(() => null))?.error ?? `Máy chủ trả về lỗi ${res.status}.`);
      const reader = res.body.pipeThrough(new TextDecoderStream()).getReader();
      let tail = "";
      for (;;) {
        const { value, done } = await reader.read();
        if (turn.current !== t) return;
        if (done) break;
        const lines = (tail + value).split("\n");
        tail = lines.pop()!;
        for (const line of lines) {
          const event = JSON.parse(line) as TutorEvent;
          if ("error" in event) { failure = event.error; continue; }
          if ("servedBy" in event) { t.servedBy = event.servedBy; continue; }
          t.reply += event.text;
          const reply = spokenOnly(normalizeMath(t.reply));
          setChat((c) => [...c.slice(0, -1), { role: "assistant", text: reply }]);
          perform(splitter.push(event.text));
        }
      }
      perform(splitter.flush());
    } catch (error) {
      if (turn.current !== t) return;
      failure = error instanceof Error ? error.message : "Mất kết nối tới gia sư.";
    }
    if (!drew) for (const [tag, sentence] of said) { const found = formulasIn(normalizeMath(sentence)); if (found.length) place(tag, found); }
    // Lệnh vẽ đứng sau câu cuối thì hiện cùng câu cuối.
    const last = nextTag.current - 1;
    setBoard((b) => b.map((p) => (p.at > last ? { ...p, at: last } : p)));
    voice.current?.endSpeech();
    const willSpeak = Boolean(voice.current && (t.sentenceAt || speaking.current));
    turn.current = willSpeak && t.sentenceAt && !t.measured ? t : null;
    if (t.reply.trim()) history.current.push({ role: "assistant", text: t.reply.trim() });
    // Lịch sử đã có câu trả lời; giữ lượt chỉ để đo lúc tiếng đầu tiên phát ra.
    t.reply = "";
    if (failure) setNotice(failure);
    if (!willSpeak) rest();
    setChat((c) => (c.at(-1)?.text === "" ? c.slice(0, -1) : c));
  }

  function readAloud(source: string) {
    interrupt();
    say(source);
    voice.current?.endSpeech();
  }

  return {
    phase, notice, setNotice, partial, chat, board, now, micOn, soundOn, paused, tempo, fast,
    connect, disconnect, open, toggleMic, toggleSound, nextTempo, toggleFast, setPaused, interrupt, reset, restore, ask, readAloud,
    addNote: (note: string) => { notes.current = [...notes.current.slice(-9), note]; },
    history: () => history.current,
    level: () => voice.current?.level() ?? 0,
    mix: () => voice.current?.mix() ?? null,
  };
}
