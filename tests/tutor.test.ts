import assert from "node:assert/strict";
import { test } from "node:test";
import { tutorSystem, type ChatTurn, type LessonProblem } from "../lib/tutor.ts";
import { isNod } from "../lib/voice.ts";

const problem: LessonProblem = { statement: "Tính $x$", solution: "", verified: false };
const first: ChatTurn[] = [{ role: "user", text: "Thầy giảng bài này cho em với." }];
const later: ChatTurn[] = [...first, { role: "assistant", text: "Em hiểu đề chưa?" }, { role: "user", text: "Em hiểu rồi" }];
const told = (messages: ChatTurn[], more: Partial<LessonProblem> = {}) => tutorSystem({ problem: { ...problem, ...more }, messages }).join("\n");

test("giải nháp muộn hay hỏng thì chỉ lượt mở đầu phải chờ, lượt sau thầy vẫn giảng tiếp được", () => {
  assert.match(told(first), /Lời giải nháp chưa xong/);
  assert.doesNotMatch(told(later), /chưa khẳng định|Lời giải nháp chưa xong/);
  assert.match(told(later), /giảng tiếp từ chỗ đang dừng/);
  for (const messages of [first, later]) assert.match(told(messages, { solution: "Đáp án: 2" }), /Đáp án: 2\n\nGiảng lần lượt/);
});

test("tiếng đệm của em không ngắt lời thầy, câu có ý thì có", () => {
  for (const text of ["dạ", "Vâng ạ", "ừ ừ", "dạ, vâng."]) assert.equal(isNod(text), true, text);
  for (const text of ["rồi", "em hiểu rồi", "dạ em chưa hiểu", "khoan", "sao vậy thầy", "mười hai"]) assert.equal(isNod(text), false, text);
});
