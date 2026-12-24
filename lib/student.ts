import { isGrade, type Grade } from "./grades";

const ID = "teacher-student", NAME = "teacher-name", GRADE = "teacher-grade";

/** Mã ngẫu nhiên của máy này; ai biết mã thì xem được bài của em, nên không hiện ra ở đâu cả. */
export function studentId(): string {
  let id = localStorage.getItem(ID);
  if (!id) localStorage.setItem(ID, (id = crypto.randomUUID()));
  return id;
}
export const studentName = () => localStorage.getItem(NAME) ?? "";
export const studentGrade = (): Grade => { const g = Number(localStorage.getItem(GRADE)); return isGrade(g) ? g : 12; };
export const saveGrade = (g: Grade) => localStorage.setItem(GRADE, String(g));
export const saveName = (name: string) => localStorage.setItem(NAME, name);

export async function post<T>(url: string, body: object | FormData, init: RequestInit = {}): Promise<T> {
  const form = body instanceof FormData;
  const res = await fetch(url, { method: "POST", ...init, headers: form ? undefined : { "Content-Type": "application/json" }, body: form ? body : JSON.stringify(body) });
  const data = await res.json().catch(() => ({ error: `Máy chủ trả về lỗi ${res.status}.` }));
  if (!res.ok) throw new Error(data.error);
  return data as T;
}
