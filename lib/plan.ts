import { EXAMS, weights, type ExamKind, type Topic } from "./exam.ts";

export type TopicProgress = { topic: Topic; right: number; total: number };
export type Goal = { exam: ExamKind; target: number; date: string };
export type Focus = { topic: Topic; mastery: number; known: boolean; weight: number };
export type Week = { from: string; topics: Topic[]; mock: boolean };
export type Plan = { focuses: Focus[]; estimate: number | null; scale: number; daysLeft: number; weeks: Week[] };

const DAY = 86_400_000;
export const scaleOf = (exam: ExamKind) => (exam === "hsa" ? 50 : 10);

/** Tỉ lệ nắm vững, kéo về 0,4 khi mới làm ít câu để một câu may mắn không thành "đã vững". */
const mastery = (p?: TopicProgress) => ((p?.right ?? 0) + 0.8) / ((p?.total ?? 0) + 2);

/** Lộ trình tính lại mỗi lần mở trang: tuần nào cũng học chỗ vừa yếu vừa chiếm nhiều điểm. */
export function makePlan(goal: Goal, progress: TopicProgress[], today: number): Plan {
  const share = weights(goal.exam), scale = scaleOf(goal.exam);
  const focuses = EXAMS[goal.exam].topics.map((topic) => { const p = progress.find((x) => x.topic === topic); return { topic, mastery: mastery(p), known: Boolean(p?.total), weight: share.get(topic) ?? 0 }; });
  const daysLeft = Math.max(0, Math.ceil((Date.parse(`${goal.date}T00:00:00`) - today) / DAY));
  const known = focuses.filter((f) => f.known);
  const covered = known.reduce((s, f) => s + f.weight, 0);
  const estimate = covered > 0.6 ? Math.round((known.reduce((s, f) => s + f.weight * f.mastery, 0) / covered) * scale * 10) / 10 : null;

  const need = new Map(focuses.map((f) => [f.topic, f.weight * (1.05 - f.mastery)]));
  const count = Math.min(12, Math.max(1, Math.ceil(daysLeft / 7)));
  const weeks: Week[] = [];
  for (let i = 0; i < count; i++) {
    const topics = [...need].sort((a, b) => b[1] - a[1]).slice(0, 2).map(([t]) => t);
    // Học xong một lượt thì nhu cầu giảm, nhường chỗ cho chủ đề khác rồi quay lại sau.
    for (const t of topics) need.set(t, need.get(t)! * 0.45);
    weeks.push({ from: new Date(today + i * 7 * DAY).toISOString().slice(0, 10), topics, mock: i % 2 === 1 || i === count - 1 });
  }
  return { focuses, estimate, scale, daysLeft, weeks };
}

export type Mistake = {
  id: string;
  topic: Topic | null;
  /** Câu trong ngân hàng thì ôn bằng câu tương tự; bài em gửi lên thì ôn lại đúng bài đó. */
  source: { kind: "bank"; key: string; seed: number } | { kind: "own"; statement: string; solution: string; check: string };
  addedAt: number;
  due: number;
  step: number;
};
/** Sau mỗi lần đúng thì giãn ra: 1, 3, 7, 16 ngày rồi rời sổ. */
export const GAPS = [1, 3, 7, 16];

/** Nhắc theo ngày chứ không theo giờ: làm sai buổi tối thì hôm sau đã tới hạn từ sáng. */
export function dueAfter(step: number, now: number): number {
  const d = new Date(now);
  d.setHours(0, 0, 0, 0);
  d.setDate(d.getDate() + GAPS[step]);
  return d.getTime();
}

/** Trả về mục đã cập nhật, hoặc null khi em đã nhớ chắc và mục rời sổ. */
export function review(m: Mistake, ok: boolean, now: number): Mistake | null {
  if (!ok) return { ...m, step: 0, due: dueAfter(0, now) };
  // Làm đúng sớm trước hạn thì chưa chứng tỏ nhớ lâu nên không tăng bậc.
  if (now < m.due) return m;
  return m.step + 1 >= GAPS.length ? null : { ...m, step: m.step + 1, due: dueAfter(m.step + 1, now) };
}
