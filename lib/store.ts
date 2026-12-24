import { createHash, randomUUID } from "node:crypto";
import { mkdirSync, readdirSync, readFileSync, renameSync, statSync, writeFileSync } from "node:fs";
import path from "node:path";
import { isKey, type Topic } from "./exam.ts";
import { dueAfter, review, type Goal, type Mistake, type TopicProgress } from "./plan.ts";
import type { LessonProblem } from "./tutor.ts";
import type { Lesson } from "./use-tutor.ts";

export type SessionData = Lesson & { problem: Omit<LessonProblem, "image">; phase: string; paused: boolean };
export type Summary = { overview: string; good: string[]; stuck: string[]; topic: Topic | null };
export type SessionRow = { id: string; student: string; name: string; startedAt: number; updatedAt: number; activeMs?: number; ended: boolean; data: SessionData; summary: Summary | null };
export type Attempt = { topic: Topic; ok: boolean; key?: string; seed?: number };

export type StoredAttempt = Attempt & { at: number };
export type Student = { name: string; goal: Goal | null; mistakes: Mistake[]; attempts: StoredAttempt[] };
const KEEP_ATTEMPTS = 3000, KEEP_MISTAKES = 300, IDLE_MS = 5 * 60_000, KEEP_PER_TOPIC = 20;

/** Mỗi buổi học và mỗi em một tệp JSON: đủ cho một lớp nhỏ trên một máy, không cần cài cơ sở dữ liệu. */
const root = () => process.env.DATA_DIR ?? path.join(/* turbopackIgnore: true */ process.cwd(), "data");
const file = (kind: "sessions" | "students", id: string) => {
  // Mã đi thẳng vào tên tệp nên phải đúng dạng UUID.
  if (!/^[0-9a-f-]{36}$/.test(id)) throw new Error("Mã không hợp lệ");
  return path.join(root(), kind, `${id}.json`);
};

function read<T>(name: string): T | null {
  try {
    return JSON.parse(readFileSync(name, "utf8")) as T;
  } catch (error) {
    if ((error as NodeJS.ErrnoException).code === "ENOENT") return null;
    throw error;
  }
}

/** Ghi ra tệp tạm rồi đổi tên, để mất điện giữa chừng không làm hỏng tệp cũ. */
function write(name: string, value: unknown) {
  mkdirSync(path.dirname(name), { recursive: true });
  const temporary = `${name}.${process.pid}.tmp`;
  writeFileSync(temporary, JSON.stringify(value));
  renameSync(temporary, name);
}

function newest(limit: number, keep: (s: SessionRow) => boolean = () => true): SessionRow[] {
  const dir = path.join(root(), "sessions");
  let names: string[];
  try { names = readdirSync(dir).filter((n) => n.endsWith(".json")); } catch { return []; }
  const out: SessionRow[] = [];
  for (const { name } of names.map((n) => ({ name: path.join(dir, n), at: statSync(path.join(dir, n)).mtimeMs })).sort((a, b) => b.at - a.at)) {
    const row = read<SessionRow>(name);
    if (row && keep(row)) out.push(row);
    if (out.length === limit) break;
  }
  return out;
}

export const store = {
  get: (id: string): SessionRow | null => (/^[0-9a-f-]{36}$/.test(id) ? read<SessionRow>(file("sessions", id)) : null),
  /** Trả về false nếu buổi học này thuộc về em khác. */
  save(id: string, student: string, name: string, data: SessionData, ended: boolean): boolean {
    const old = store.get(id), now = Date.now();
    if (old && old.student !== student) return false;
    write(file("sessions", id), { id, student, name, startedAt: old?.startedAt ?? now, updatedAt: now,
      // Chỉ cộng lúc em đang học; bỏ máy đó đi chơi hay học tiếp hôm sau thì không tính.
      activeMs: (old?.activeMs ?? 0) + (old && now - old.updatedAt < IDLE_MS ? now - old.updatedAt : 0), ended, data, summary: old?.summary ?? null } satisfies SessionRow);
    return true;
  },
  summarize(id: string, summary: Summary) {
    const row = store.get(id);
    if (row) write(file("sessions", id), { ...row, summary });
  },
  recent: (student: string, limit: number) => newest(limit, (s) => s.student === student),
  all: (limit: number) => newest(limit),
  student: (id: string): Student => read<Student>(file("students", id)) ?? { name: "", goal: null, mistakes: [], attempts: [] },
  saveProfile(id: string, name: string, goal: Goal | null) { write(file("students", id), { ...store.student(id), name, goal }); },
  /** Ghi kết quả; câu sai vào sổ lỗi sai, câu ôn lại đúng thì giãn ngày hoặc rời sổ. */
  addAttempts(id: string, attempts: Attempt[], now = Date.now()) {
    const s = store.student(id);
    s.attempts = [...s.attempts, ...attempts.map((a) => ({ ...a, at: now }))].slice(-KEEP_ATTEMPTS);
    for (const { key, seed, topic, ok } of attempts) {
      if (!key || seed === undefined || !isKey(key)) continue;
      const known = s.mistakes.find((m) => m.source.kind === "bank" && m.source.key === key);
      if (known) {
        const next = review(known, ok, now);
        s.mistakes = s.mistakes.flatMap((m) => (m !== known ? [m] : next ? [ok ? next : { ...next, source: { kind: "bank", key, seed } }] : []));
      } else if (!ok) s.mistakes.push({ id: randomUUID(), topic, source: { kind: "bank", key, seed }, addedAt: now, step: 0, due: dueAfter(0, now) });
    }
    s.mistakes = s.mistakes.slice(-KEEP_MISTAKES);
    write(file("students", id), s);
  },
  addMistake(id: string, source: Extract<Mistake["source"], { kind: "own" }>, now = Date.now()) {
    const s = store.student(id);
    if (s.mistakes.some((m) => m.source.kind === "own" && m.source.statement === source.statement)) return;
    s.mistakes = [...s.mistakes, { id: randomUUID(), topic: null, source, addedAt: now, step: 0, due: dueAfter(0, now) }].slice(-KEEP_MISTAKES);
    write(file("students", id), s);
  },
  reviewMistake(id: string, mistake: string, ok: boolean, now = Date.now()) {
    const s = store.student(id);
    s.mistakes = s.mistakes.flatMap((m) => { if (m.id !== mistake) return [m]; const next = review(m, ok, now); return next ? [next] : []; });
    write(file("students", id), s);
  },
  /** Tên gọi tắt không suy ngược ra mã riêng của em, để thanh tra mở báo cáo. */
  ref: (id: string) => createHash("sha256").update(id).digest("hex").slice(0, 16),
  byRef(ref: string): string | null {
    const names = [...new Set(newest(Infinity).map((s) => s.student))];
    return names.find((id) => store.ref(id) === ref) ?? null;
  },
};

/** Chỉ tính các câu gần nhất của mỗi chủ đề, để em tiến bộ thì thanh cũng lên theo. */
export function progressOf(attempts: Attempt[]): TopicProgress[] {
  const byTopic = new Map<Topic, boolean[]>();
  for (const a of attempts) byTopic.set(a.topic, [...(byTopic.get(a.topic) ?? []), a.ok].slice(-KEEP_PER_TOPIC));
  return [...byTopic].map(([topic, list]) => ({ topic, right: list.filter(Boolean).length, total: list.length }));
}
