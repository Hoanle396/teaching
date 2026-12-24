import { EXAMS } from "./exam.ts";
import { makePlan, type TopicProgress } from "./plan.ts";
import { progressOf, type SessionRow, type Student } from "./store.ts";

const DAY = 86_400_000;
export type Report = {
  name: string; from: number; to: number;
  sessions: number; minutes: number; days: number;
  answered: number; right: number; before: { answered: number; right: number };
  strong: TopicProgress[]; weak: TopicProgress[]; stuck: string[]; notebook: { waiting: number; added: number };
  goal: { label: string; target: number; scale: number; daysLeft: number; estimate: number | null } | null;
  next: string[];
};

/** Thứ Hai đầu tuần chứa thời điểm `at`, theo giờ của máy chủ. */
export function weekStart(at: number): number {
  const d = new Date(at);
  d.setHours(0, 0, 0, 0);
  d.setDate(d.getDate() - ((d.getDay() + 6) % 7));
  return d.getTime();
}

export function makeReport(student: Student, sessions: SessionRow[], from: number, now: number): Report {
  const end = new Date(from); end.setDate(end.getDate() + 7);
  const start = new Date(from); start.setDate(start.getDate() - 7);
  const to = end.getTime();
  const inside = (t: number, a = from, b = to) => t >= a && t < b;
  const week = student.attempts.filter((a) => inside(a.at)), last = student.attempts.filter((a) => inside(a.at, start.getTime(), from));
  const learned = sessions.filter((s) => inside(s.updatedAt));
  const topics = progressOf(student.attempts.filter((a) => a.at < to)).filter((t) => t.total >= 2);
  const rate = (t: TopicProgress) => t.right / t.total;
  const plan = student.goal ? makePlan(student.goal, progressOf(student.attempts), Math.max(from, Math.min(now, to))) : null;
  const active = new Set([...learned.map((s) => s.updatedAt), ...week.map((a) => a.at)].map((t) => new Date(t).toDateString()));
  return {
    name: student.name || learned[0]?.name || "Học sinh", from, to: to - DAY,
    sessions: learned.length, minutes: Math.round(learned.reduce((s, x) => s + (x.activeMs ?? 0), 0) / 60_000), days: active.size,
    answered: week.length, right: week.filter((a) => a.ok).length, before: { answered: last.length, right: last.filter((a) => a.ok).length },
    strong: topics.filter((t) => rate(t) >= 0.8).sort((a, b) => rate(b) - rate(a)).slice(0, 4),
    weak: topics.filter((t) => rate(t) < 0.6).sort((a, b) => rate(a) - rate(b)).slice(0, 4),
    stuck: [...new Set(learned.flatMap((s) => s.summary?.stuck ?? []))].slice(0, 5),
    notebook: { waiting: student.mistakes.length, added: student.mistakes.filter((m) => inside(m.addedAt)).length },
    goal: student.goal && plan ? { label: EXAMS[student.goal.exam].label, target: student.goal.target, scale: plan.scale, daysLeft: plan.daysLeft, estimate: plan.estimate } : null,
    next: plan?.weeks[0]?.topics ?? topics.filter((t) => rate(t) < 0.8).slice(0, 2).map((t) => t.topic),
  };
}
