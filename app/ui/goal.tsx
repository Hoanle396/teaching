"use client";

import { useState } from "react";
import { EXAMS, type ExamKind } from "../../lib/exam";
import { GRADES, type Grade } from "../../lib/grades";
import { scaleOf, type Goal } from "../../lib/plan";

/** Em học để làm gì: kỳ thi, điểm mong muốn và ngày thi quyết định lộ trình. */
export function GoalForm({ name, grade, goal, onSave, onCancel }: { name: string; grade: Grade; goal: Goal | null; onSave(name: string, grade: Grade, goal: Goal): void; onCancel?(): void }) {
  const [who, setWho] = useState(name);
  const [level, setLevel] = useState<Grade>(grade);
  const [exam, setExam] = useState<ExamKind>(goal?.exam ?? "thpt");
  const [target, setTarget] = useState(String(goal?.target ?? 8));
  const [date, setDate] = useState(goal?.date ?? "");
  const scale = scaleOf(exam), value = Number(target.replace(",", "."));
  const valid = value > 0 && value <= scale && Boolean(date);
  function choose(kind: ExamKind) {
    setExam(kind);
    setLevel(EXAMS[kind].grade);
    setTarget(kind === "hsa" ? "35" : "8");
  }
  return (
    <form className="goal" onSubmit={(e) => { e.preventDefault(); if (valid) onSave(who.trim(), level, { exam, target: value, date }); }}>
      <fieldset><legend>Em ôn cho kỳ thi nào?</legend><div className="labels">{(Object.keys(EXAMS) as ExamKind[]).map((kind) => <button key={kind} type="button" aria-pressed={exam === kind} onClick={() => choose(kind)}>{EXAMS[kind].label}</button>)}</div></fieldset>
      <div className="fields">
        <label>Tên em<input value={who} maxLength={40} onChange={(e) => setWho(e.target.value)} placeholder="Ví dụ: Minh" /></label>
        <label>Đang học lớp<select value={level} onChange={(e) => setLevel(Number(e.target.value) as Grade)}>{GRADES.map((g) => <option key={g} value={g}>{g}</option>)}</select></label>
        <label>Điểm mong muốn, trên {scale}<input inputMode="decimal" value={target} onChange={(e) => setTarget(e.target.value)} /></label>
        <label>Ngày thi<input type="date" value={date} onChange={(e) => setDate(e.target.value)} /></label>
      </div>
      <div className="steps"><button className="solid" disabled={!valid}>Lập lộ trình</button>{onCancel && <button type="button" onClick={onCancel}>Thôi</button>}</div>
    </form>
  );
}
