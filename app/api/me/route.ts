import { reject } from "../../../lib/access";
import { EXAMS, isKey, TOPICS } from "../../../lib/exam";
import { scaleOf, type Goal } from "../../../lib/plan";
import { progressOf, store, type Attempt } from "../../../lib/store";
import { MAX_STATEMENT } from "../../../lib/tutor";

const ID = /^[0-9a-f-]{36}$/;
const bad = () => Response.json({ error: "Yêu cầu không hợp lệ." }, { status: 400 });

export async function GET(request: Request) {
  const rejected = reject(request);
  if (rejected) return rejected;
  const id = new URL(request.url).searchParams.get("student") ?? "";
  if (!ID.test(id)) return bad();
  const { goal, mistakes, attempts, name } = store.student(id);
  return Response.json({ name, goal, mistakes, topics: progressOf(attempts), recent: store.recent(id, 4) });
}

const isGoal = (g: Partial<Goal> | null): g is Goal => Boolean(g && g.exam && Object.hasOwn(EXAMS, g.exam) && typeof g.target === "number" && g.target > 0 && g.target <= scaleOf(g.exam) && typeof g.date === "string" && /^\d{4}-\d\d-\d\d$/.test(g.date) && Number.isFinite(Date.parse(g.date)));
const isAttempt = (a: Partial<Attempt> | null) => Boolean(a && TOPICS.some((t) => t === a.topic) && typeof a.ok === "boolean" && (a.key === undefined || (isKey(a.key) && Number.isInteger(a.seed))));

export async function POST(request: Request) {
  const rejected = reject(request);
  if (rejected) return rejected;
  const b = await request.json().catch(() => null);
  if (!b || typeof b.student !== "string" || !ID.test(b.student)) return bad();
  if (b.profile) {
    if (typeof b.profile.name !== "string" || (b.profile.goal !== null && !isGoal(b.profile.goal))) return bad();
    const g = b.profile.goal as Goal | null;
    store.saveProfile(b.student, b.profile.name.trim().slice(0, 40), g && { exam: g.exam, target: g.target, date: g.date });
  } else if (b.attempts) {
    if (!Array.isArray(b.attempts) || b.attempts.length > 60 || !b.attempts.every(isAttempt)) return bad();
    store.addAttempts(b.student, (b.attempts as Attempt[]).map(({ topic, ok, key, seed }) => ({ topic, ok, key, seed })));
  } else if (b.mistake) {
    const { statement, solution, check } = b.mistake;
    if (typeof statement !== "string" || !statement.trim() || statement.length > MAX_STATEMENT || typeof solution !== "string" || solution.length > 8000 || typeof check !== "string" || check.length > 20) return bad();
    store.addMistake(b.student, { kind: "own", statement, solution, check });
  } else if (b.review) {
    if (typeof b.review.id !== "string" || typeof b.review.ok !== "boolean") return bad();
    store.reviewMistake(b.student, b.review.id, b.review.ok);
  } else return bad();
  return Response.json({ ok: true });
}
