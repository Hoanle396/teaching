"use client";

import { useState } from "react";
import { Teacher } from "./ui/teacher";

export function Enter({ title = "Mời em vào lớp", label = "Mã vào lớp" }) {
  const [code, setCode] = useState("");
  const [error, setError] = useState("");
  const [busy, setBusy] = useState(false);
  async function submit(e: React.FormEvent) {
    e.preventDefault();
    setBusy(true);
    setError("");
    try {
      const res = await fetch("/api/enter", { method: "POST", headers: { "Content-Type": "application/json" }, body: JSON.stringify({ code }) });
      if (res.ok) return location.reload();
      setError((await res.json().catch(() => null))?.error ?? "Không vào được lớp. Thử lại nhé.");
    } catch {
      setError("Mất mạng. Em thử lại nhé.");
    }
    setBusy(false);
  }
  return (
    <div className="app door">
      <main>
        <Teacher phase="ready" listening={false} level={() => 0} />
        <h1>{title}</h1>
        <form className="card enter" onSubmit={submit}>
          <label htmlFor="code">{label}</label>
          <input id="code" value={code} onChange={(e) => setCode(e.target.value)} autoComplete="off" autoCapitalize="none" spellCheck={false} maxLength={60} />
          {error && <p className="alert" role="alert">{error}</p>}
          <button className="solid" disabled={!code.trim() || busy}>Vào</button>
        </form>
      </main>
    </div>
  );
}
