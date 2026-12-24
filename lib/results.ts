import type { EngineId } from "./voice.ts";
import type { ModelId } from "./tutor.ts";

export const REGIONS = ["Bắc", "Trung", "Nam"] as const;
export type Region = (typeof REGIONS)[number];

type Base = { at: string; problemId: number; engine: EngineId; tester: string; region: Region };
export type Result =
  | (Base & { kind: "speak"; ok: boolean })
  | (Base & { kind: "listen"; ok: boolean; transcript: string })
  | (Base & { kind: "turn"; model: ModelId; servedBy?: string; heardMs: number; sentenceMs: number; voiceMs: number; totalMs: number });

export const TARGET_MS = 1500;
export const TARGET_RATE = 0.9;

export function percentile(values: number[], p: number): number | null {
  if (values.length === 0) return null;
  const sorted = [...values].sort((a, b) => a - b);
  return sorted[Math.min(sorted.length - 1, Math.ceil(p * sorted.length) - 1)];
}

/** Mỗi người chấm mỗi câu một lần; lần chấm sau thay lần trước. */
export function addResult(all: Result[], next: Result): Result[] {
  if (next.kind === "turn") return [...all, next];
  return [...all.filter((r) => !(r.kind === next.kind && r.problemId === next.problemId && r.engine === next.engine && r.tester === next.tester && r.region === next.region)), next];
}

export function rate(all: Result[], kind: "speak" | "listen", engine: EngineId, region?: Region) {
  const rows = all.filter((r) => r.kind === kind && r.engine === engine && (!region || r.region === region)) as Extract<Result, { ok: boolean }>[];
  return { ok: rows.filter((r) => r.ok).length, total: rows.length };
}

export function turnTimes(all: Result[], engine: EngineId, model: ModelId) {
  return all.flatMap((r) => (r.kind === "turn" && r.engine === engine && r.model === model ? [r] : []));
}
