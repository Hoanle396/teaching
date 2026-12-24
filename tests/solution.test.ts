import assert from "node:assert/strict";
import { test } from "node:test";
import { asText, parseMarking, parseSolution } from "../lib/solution.ts";

test("tách lời giải thành bước, cách nhanh, Casio và phép kiểm tra", () => {
  const { solution, checks } = parseSolution(`**ĐÁP ÁN:** B. \\(1\\)
BƯỚC 1: Chọn cách làm
VÌ SAO: Tích của đa thức và mũ
LÀM: Đặt $u = x$
dòng hai
**BƯỚC:** 2. Thế cận
LÀM: Ra $1$
CÁCH NHANH: Bấm máy
CASIO: tichphan | x*e^x | 0 | 1
KIEMTRA tichphan | x*e^x | 0 | 1 | = 1`);
  assert.equal(solution.answer, "B. $1$");
  assert.deepEqual(solution.steps, [{ title: "Chọn cách làm", why: "Tích của đa thức và mũ", work: "Đặt $u = x$\ndòng hai" }, { title: "Thế cận", why: "", work: "Ra $1$" }]);
  assert.equal(solution.quick, "Bấm máy");
  assert.equal(solution.casio?.kind, "casio");
  assert.equal(checks.length, 1);
  assert.match(asText(solution), /Bước 2\. Thế cận/);
});

test("mô hình không theo mẫu thì không mất lời giải; Casio sai mẫu thì bỏ", () => {
  assert.equal(parseSolution("Ta có $x = 1$.").solution.steps[0].work, "Ta có $x = 1$.");
  const s = parseSolution("ĐÁP ÁN: 1\nBƯỚC: A\nLÀM: b\nCÁCH NHANH: Không có\nCASIO: abc | 1").solution;
  assert.equal(s.quick, "");
  assert.equal(s.casio, null);
});

test("đọc kết quả chấm từng dòng", () => {
  assert.deepEqual(parseMarking("DÒNG: $y' = 3x^2$\nĐÁNH GIÁ: Đúng\nNHẬN XÉT:\nDÒNG: $x = 2$\nĐÁNH GIÁ: sai\nNHẬN XÉT: Em quên nghiệm âm.\nTỔNG KẾT: Sai từ dòng 2."), {
    marks: [{ line: "$y' = 3x^2$", verdict: "ok", note: "" }, { line: "$x = 2$", verdict: "wrong", note: "Em quên nghiệm âm." }], summary: "Sai từ dòng 2." });
});
