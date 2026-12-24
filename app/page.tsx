import { existsSync } from "node:fs";
import { homedir } from "node:os";
import path from "node:path";
import { cookies } from "next/headers";
import { COOKIE, hasAccess, INSPECTOR_COOKIE, isInspector } from "../lib/access";
import { MODELS } from "../lib/tutor";
import type { EngineId } from "../lib/voice";
import { Enter } from "./enter";
import { Study } from "./study";
import "./study.css";

export default async function Page() {
  const jar = await cookies(), inspector = isInspector(jar.get(INSPECTOR_COOKIE)?.value);
  if (!inspector && !hasAccess(jar.get(COOKIE)?.value)) return <Enter />;
  const claude = Boolean(process.env.ANTHROPIC_API_KEY) || existsSync(path.join(homedir(), ".config/anthropic/credentials"));
  const freeai = Boolean(process.env.FREEAI_API_KEY);
  // Khi chạy thật, giọng của thầy cần voice-server nằm sau cùng địa chỉ web, như trong compose.yaml.
  const engines: EngineId[] = [...(process.env.NODE_ENV !== "production" || process.env.LOCAL_VOICE === "1" ? ["local" as const] : []), "browser", ...(process.env.SONIOX_API_KEY ? ["soniox" as const] : [])];
  return <Study mayEnroll={inspector} engines={engines} models={MODELS.filter((m) => (m.provider === "claude" ? claude : freeai)).map((m) => m.id)} />;
}
