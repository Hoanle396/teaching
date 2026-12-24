import { existsSync } from "node:fs";
import { homedir } from "node:os";
import path from "node:path";
import { cookies } from "next/headers";
import { COOKIE, hasAccess } from "../lib/access";
import { MODELS } from "../lib/tutor";
import type { EngineId } from "../lib/voice";
import { Enter } from "./enter";
import { Study } from "./study";
import "./study.css";

export default async function Page() {
  if (!hasAccess((await cookies()).get(COOKIE)?.value)) return <Enter />;
  const claude = Boolean(process.env.ANTHROPIC_API_KEY) || existsSync(path.join(homedir(), ".config/anthropic/credentials"));
  const freeai = Boolean(process.env.FREEAI_API_KEY);
  // Giọng chạy trên máy chỉ có khi trang và voice-server ở cùng máy với người học.
  const engines: EngineId[] = [...(process.env.NODE_ENV === "production" ? [] : ["local" as const]), "browser", ...(process.env.SONIOX_API_KEY ? ["soniox" as const] : [])];
  return <Study engines={engines} models={MODELS.filter((m) => (m.provider === "claude" ? claude : freeai)).map((m) => m.id)} />;
}
