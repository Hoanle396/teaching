"use client";

import { useEffect, useState } from "react";
import type { Report } from "../../lib/report";
import { MathText } from "../ui/math";
import { Head, InspectorShell, Shell } from "../ui/shell";

const day = (ms: number) => new Date(ms).toLocaleDateString("vi-VN", { day: "numeric", month: "numeric" });
const lower = (t: string) => t.toLowerCase().replace("viète", "Viète");
const percent = (right: number, total: number) => `${Math.round((right / total) * 100)}%`;
const number = (n: number) => n.toLocaleString("vi-VN", { maximumFractionDigits: 1 });

/** Tin nhắn ngắn, không có công thức, để gửi qua Zalo. */
function message(r: Report): string {
  return [
    `Báo cáo học Toán của ${r.name}, tuần ${day(r.from)} đến ${day(r.to)}`,
    `- Học ${r.days} ngày, ${r.sessions} buổi với thầy, khoảng ${r.minutes} phút.`,
    r.answered ? `- Làm ${r.answered} câu, đúng ${percent(r.right, r.answered)}${r.before.answered ? ` (tuần trước ${percent(r.before.right, r.before.answered)})` : ""}.` : "- Tuần này chưa làm câu luyện tập nào.",
    r.strong.length ? `- Đang vững: ${r.strong.map((t) => lower(t.topic)).join("; ")}.` : "",
    r.weak.length ? `- Cần luyện thêm: ${r.weak.map((t) => lower(t.topic)).join("; ")}.` : "",
    r.goal ? `- Mục tiêu ${number(r.goal.target)}/${r.goal.scale} (${r.goal.label}), còn ${r.goal.daysLeft} ngày.${r.goal.estimate !== null ? ` Ước chừng hiện tại ${number(r.goal.estimate)}.` : ""}` : "",
    r.next.length ? `- Tuần tới học: ${r.next.map((t) => lower(t)).join("; ")}.` : "",
  ].filter(Boolean).join("\n");
}

const Frame = ({ inspector, children }: { inspector: boolean; children: React.ReactNode }) => (inspector ? <InspectorShell>{children}</InspectorShell> : <Shell tab="tien-do">{children}</Shell>);

export function ReportView() {
  const [back, setBack] = useState(0);
  const [report, setReport] = useState<Report | null>(null);
  const [error, setError] = useState("");
  const [copied, setCopied] = useState(false);
  const [inspector, setInspector] = useState(false);
  useEffect(() => {
    const q = new URLSearchParams(location.search);
    setInspector(q.has("ref"));
    q.set("back", String(back));
    setCopied(false);
    fetch(`/api/report?${q}`).then(async (r) => { const d = await r.json(); if (r.ok) { setReport(d); setError(""); } else setError(d.error); }).catch(() => setError("Không tải được báo cáo."));
  }, [back]);
  const r = report;
  return (
    <Frame inspector={inspector}><main className="page report">
      <Head title="Báo cáo tuần" note={r ? `${day(r.from)} đến ${day(r.to)}` : ""}><button onClick={() => setBack(back + 1)}>Tuần trước</button><button disabled={!back} onClick={() => setBack(back - 1)}>Tuần sau</button></Head>
      {error && <p className="alert" role="alert">{error}</p>}
      {r && <article className="card">
        <h2 className="who">{r.name}</h2>
        <dl>
          <div><dt>Ngày có học</dt><dd>{r.days}</dd></div>
          <div><dt>Buổi với thầy</dt><dd>{r.sessions}</dd></div>
          <div><dt>Phút học với thầy</dt><dd>{r.minutes}</dd></div>
          <div><dt>Câu đã làm</dt><dd>{r.answered}</dd></div>
          <div><dt>Tỉ lệ đúng</dt><dd>{r.answered ? percent(r.right, r.answered) : "–"}</dd></div>
        </dl>
        {r.before.answered > 0 && r.answered > 0 && <p>Tuần trước em làm {r.before.answered} câu, đúng {percent(r.before.right, r.before.answered)}.</p>}
        {r.goal && <p>Mục tiêu <b>{number(r.goal.target)}</b> trên {r.goal.scale}, kỳ thi {r.goal.label}, còn {r.goal.daysLeft} ngày. {r.goal.estimate !== null ? <>Ước chừng hiện tại <b>{number(r.goal.estimate)}</b>, tính từ các câu luyện tập nên chỉ để tham khảo.</> : "Chưa đủ bài làm để ước lượng điểm."}</p>}
        {r.strong.length > 0 && <><h2>Đang vững</h2><ul>{r.strong.map((t) => <li key={t.topic}>{t.topic}: đúng {t.right} trên {t.total} câu gần đây</li>)}</ul></>}
        {r.weak.length > 0 && <><h2>Cần luyện thêm</h2><ul>{r.weak.map((t) => <li key={t.topic}>{t.topic}: đúng {t.right} trên {t.total} câu gần đây</li>)}</ul></>}
        {r.stuck.length > 0 && <><h2>Chỗ em còn vướng trong buổi học</h2><ul>{r.stuck.map((x) => <li key={x}><MathText>{x}</MathText></li>)}</ul></>}
        <h2>Sổ lỗi sai</h2><p>{r.notebook.waiting ? `${r.notebook.waiting} câu đang chờ ôn lại, ${r.notebook.added} câu mới thêm trong tuần.` : "Không còn câu nào chờ ôn."}</p>
        {r.next.length > 0 && <><h2>Tuần tới</h2><p>Tập trung vào {r.next.map((t) => lower(t)).join(" và ")}.</p></>}
        {!r.answered && !r.sessions && <p>Tuần này chưa có hoạt động học nào được ghi lại.</p>}
      </article>}
      <div className="steps no-print">
        <button className="solid" disabled={!r} onClick={() => navigator.clipboard.writeText(message(r!)).then(() => setCopied(true)).catch(() => setError("Trình duyệt không cho chép. Dùng nút in để lưu PDF."))}>{copied ? "Đã chép" : "Chép tin nhắn gửi phụ huynh"}</button>
        <button onClick={() => print()} disabled={!r}>In hoặc lưu PDF</button>
      </div>
    </main></Frame>
  );
}
