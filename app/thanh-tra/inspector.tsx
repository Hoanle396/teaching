"use client";

import { useEffect, useRef, useState } from "react";
import type { LiveMessage } from "../../lib/live";
import type { SessionRow } from "../../lib/store";
import { post } from "../../lib/student";
import { BoardItems } from "../ui/board";
import { MathText } from "../ui/math";
import { Head, InspectorShell } from "../ui/shell";

type Row = SessionRow & { online: boolean; ref: string };
const PHASES: Record<string, string> = { off: "Em chưa bật giọng nói", connecting: "Đang vào lớp", ready: "Thầy đang đợi em trả lời", thinking: "Thầy đang nghĩ", speaking: "Thầy đang nói" };
const time = (ms: number) => new Date(ms).toLocaleString("vi-VN", { hour: "2-digit", minute: "2-digit", day: "numeric", month: "numeric" });
const get = async (id?: string): Promise<Row[]> => {
  const res = await fetch(`/api/inspect${id ? `?id=${id}` : ""}`);
  if (!res.ok) throw new Error((await res.json().catch(() => null))?.error ?? "Không tải được danh sách.");
  return (await res.json()).sessions;
};

export function Inspector() {
  const [rows, setRows] = useState<Row[] | null>(null);
  const [id, setId] = useState("");
  const [row, setRow] = useState<Row | null>(null);
  const [note, setNote] = useState("");
  const [status, setStatus] = useState("");
  const [sound, setSound] = useState<"off" | "calling" | "on">("off");
  const audio = useRef<HTMLAudioElement>(null);
  const call = useRef<{ peer: string; pc: RTCPeerConnection; timer: ReturnType<typeof setTimeout> } | null>(null);

  useEffect(() => {
    const load = () => get().then(setRows).catch((e) => setStatus((e as Error).message));
    void load();
    const timer = setInterval(load, 5000);
    return () => clearInterval(timer);
  }, []);

  function hangUp() {
    if (call.current) { clearTimeout(call.current.timer); call.current.pc.close(); }
    call.current = null;
    setSound("off");
  }

  // Nhận xét được viết sau khi em rời lớp, lúc kênh trực tiếp đã đóng.
  useEffect(() => { const r = rows?.find((x) => x.id === id); if (r) setRow(r); }, [rows, id]);

  // Mở kênh trực tiếp chính là "dự giờ": em học sinh thấy ngay có thanh tra.
  const live = Boolean(rows?.find((r) => r.id === id)?.online);
  useEffect(() => {
    if (!id) return;
    const load = () => get(id).then(([r]) => setRow(r ?? null)).catch(() => {});
    void load();
    if (!live) return;
    const events = new EventSource(`/api/session/${id}/live`);
    events.onmessage = async (e) => {
      const m = JSON.parse(e.data) as LiveMessage;
      if (m.type === "update") void load();
      else if (m.type === "offer" && call.current?.peer === m.peer) {
        const { pc } = call.current;
        await pc.setRemoteDescription({ type: "offer", sdp: m.sdp });
        await pc.setLocalDescription(await pc.createAnswer());
        if (pc.iceGatheringState !== "complete") await new Promise<void>((done) => { pc.onicegatheringstatechange = () => { if (pc.iceGatheringState === "complete") done(); }; setTimeout(done, 1500); });
        await send({ type: "answer", peer: m.peer, sdp: pc.localDescription!.sdp });
      }
    };
    return () => { events.close(); hangUp(); };
  }, [id, live]);

  async function send(message: LiveMessage): Promise<boolean> {
    try { await post(`/api/session/${id}/live`, message); return true; } catch (e) { setStatus((e as Error).message); return false; }
  }

  async function listen() {
    if (sound !== "off") return hangUp();
    setStatus("");
    setSound("calling");
    const pc = new RTCPeerConnection(), peer = crypto.randomUUID();
    pc.ontrack = (e) => { audio.current!.srcObject = e.streams[0]; void audio.current!.play(); };
    pc.onconnectionstatechange = () => { if (pc.connectionState === "connected") { clearTimeout(call.current?.timer); setSound("on"); } if (pc.connectionState === "failed") hangUp(); };
    const timer = setTimeout(() => { hangUp(); setStatus("Không nối được tiếng. Em có thể đang dùng giọng của trình duyệt, hoặc ở một mạng khác. Bạn vẫn xem được bảng và lời thoại."); }, 8000);
    call.current = { peer, pc, timer };
    if (!(await send({ type: "listen", peer }))) hangUp();
  }

  async function sendNote(e: React.FormEvent) {
    e.preventDefault();
    if (await send({ type: "note", text: note.trim() })) { setNote(""); setStatus("Đã dặn thầy. Thầy sẽ làm theo từ lượt nói tới, em không thấy lời dặn."); }
  }

  const d = row?.data;
  return (
    <InspectorShell><div className="inspect">
      <aside className="card">
        <h2>Buổi học</h2>
        {!rows ? <p>Đang tải</p> : !rows.length ? <p>Chưa có buổi học nào. Khi em bắt đầu học, buổi học hiện ở đây.</p> : <ul>{rows.map((r) => (
          <li key={r.id}><button aria-current={r.id === id} onClick={() => { setId(r.id); setRow(null); setStatus(""); }}>
            <b>{r.name}</b>{r.online && <em>Đang học</em>}<small>{time(r.updatedAt)}</small><span><MathText>{r.data.problem.statement.split("\n")[0]}</MathText></span>
          </button></li>
        ))}</ul>}
      </aside>
      {!d || !row ? <main className="card nothing"><p>{id ? "Đang mở buổi học" : "Chọn một buổi học để xem bảng, lời thoại và nhận xét."}</p>{status && <p className="alert" role="alert">{status}</p>}</main> : (
        <main>
          <Head title={row.name} note={live ? (d.paused ? "Đang tạm dừng" : PHASES[d.phase] ?? "Đang học") : `Đã rời lớp lúc ${time(row.updatedAt)}`}>
            <a className="btn" href={`/bao-cao?ref=${row.ref}`}>Báo cáo tuần</a>
            {live && <><button aria-pressed={sound === "on"} onClick={() => void listen()}>{sound === "on" ? "Ngừng nghe" : sound === "calling" ? "Đang nối tiếng" : "Nghe trực tiếp"}</button>
              <button aria-pressed={d.paused} onClick={() => void send({ type: "pause", on: !d.paused })}>{d.paused ? "Cho học tiếp" : "Tạm dừng"}</button></>}
          </Head>
          {live && <form onSubmit={sendNote}><input value={note} onChange={(e) => setNote(e.target.value)} maxLength={500} aria-label="Dặn riêng thầy" placeholder="Dặn riêng thầy, ví dụ: giảng chậm lại, cho em tự tính" /><button className="solid" disabled={!note.trim()}>Dặn thầy</button></form>}
          {status && <p className="status" role="status">{status}</p>}
          <audio ref={audio} />
          {row.summary && <section className="card summary"><h3>Nhận xét sau buổi{row.summary.topic && `: ${row.summary.topic}`}</h3><p><MathText>{row.summary.overview}</MathText></p>
            {row.summary.good.length > 0 && <><b>Nắm được</b><ul>{row.summary.good.map((x) => <li key={x}><MathText>{x}</MathText></li>)}</ul></>}
            {row.summary.stuck.length > 0 && <><b>Còn vướng</b><ul>{row.summary.stuck.map((x) => <li key={x}><MathText>{x}</MathText></li>)}</ul></>}</section>}
          <div className="views">
            <div className="board"><div className="given"><MathText>{d.problem.statement}</MathText></div><BoardItems items={d.board} tag={Infinity} /></div>
            <div className="card talk">{d.chat.map((c, i) => c.text && <p key={i} className={c.role}><MathText>{c.text}</MathText></p>)}</div>
          </div>
        </main>
      )}
    </div></InspectorShell>
  );
}
