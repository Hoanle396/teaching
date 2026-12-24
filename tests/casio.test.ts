import assert from "node:assert/strict";
import { test } from "node:test";
import { parseCommand } from "../lib/board.ts";
import { casioGuide } from "../lib/casio.ts";

const keys = (tool: string, ...args: string[]) => casioGuide(tool, args).steps.map((s) => s.keys.map((p) => p.key + (p.as ? `(${p.as})` : "")).join(" "));
const screen = (tool: string, ...args: string[]) => casioGuide(tool, args).screen;

// Các chuỗi phím dưới đây chép từ ví dụ trong Hướng dẫn sử dụng fx-580VN X của Casio.
test("khớp ví dụ của Casio", () => {
  assert.deepEqual(keys("tichphan", "sin(x)", "0", "pi").slice(2), ["∫ sin x )", "▶ 0", "▶ SHIFT ×10ˣ(π) ="]);
  assert.deepEqual(keys("tichphan", "ln(x)", "1", "e").slice(1), ["∫ ln x )", "▶ 1", "▶ ALPHA ×10ˣ(e) ="]);
  assert.deepEqual(keys("daoham", "sin(x)", "pi/2").slice(2), ["SHIFT ∫(d/dx) sin x )", "▶ ▭/▭ SHIFT ×10ˣ(π) ▼ 2 ="]);
  assert.deepEqual(keys("phuongtrinh", "x^3+3*x^2-2"), ["MENU 9 2 3", "1 = 3 = 0 = (−) 2 =", "= ▼"]);
  assert.deepEqual(keys("tohop", "10", "4")[1], "10 SHIFT ÷(nCr) 4 =");
  assert.deepEqual(keys("vohuong", "(-1;0;1)", "(1;2;0)").slice(1), ["OPTN 1(Define) 2(VctB) 3(3 chiều) 1 = 2 = 0 =", "AC OPTN 3(VctA) OPTN ▼ 2(•) OPTN 4(VctB) ="]);
  assert.deepEqual(keys("bang", "x^2+1/2", "-1", "1", "0.5"), ["MENU 8 x x² + ▭/▭ 1 ▼ 2 =", "=", "(−) 1 = 1 = 0.5 = ="]);
});

test("thoát khỏi ô mũ trước khi sang cận", () => {
  assert.deepEqual(keys("tichphan", "x*e^x", "0", "1").slice(1), ["∫ x SHIFT ln(eˣ) x ▶", "▶ 0", "▶ 1 ="]);
  assert.equal(keys("giatri", "(x+1)^3-2*3", "2")[1], "( x + 1 ) xⁿ 3 ▶ − 2 × 3");
  assert.equal(keys("solve", "x^3-cos(x)", "1")[2], "x xⁿ 3 ▶ − cos x ) ALPHA CALC(=) 0");
});

test("kết quả máy hiện", () => {
  assert.equal(screen("tichphan", "x^2", "0", "2"), "8/3 ≈ 2,666667");
  assert.equal(screen("tichphan", "x*e^x", "0", "1"), "1");
  assert.equal(screen("daoham", "x^3-3x", "2"), "9");
  assert.equal(screen("phuongtrinh", "x^2-3x+2=0"), "x = 1;  x = 2");
  assert.match(screen("phuongtrinh", "x^2+2x+3"), /^Không có nghiệm thực/);
  assert.match(screen("phuongtrinh", "x^3-3x+2"), /^x = −2;  x = 1\./);
  assert.equal(screen("cohuong", "1;2;-1", "3;0;1"), "(2; −4; −6)");
  assert.equal(screen("chinhhop", "10", "4"), "5040");
  assert.match(screen("thongke", "1;3;5", "1;2;1"), /^Trung bình x̅ = 3;  σ²x = 2 .*σx ≈ 1,414214/);
  assert.match(screen("solve", "x^3-cos(x)", "1"), /^x ≈ 0,865474\./);
});

test("lệnh sai thì không hiện phím sai", () => {
  for (const bad of ["casio: tichphan | x^2 | 0", "casio: nguyenham | x^2", "casio: phuongtrinh | x^5-1", "casio: phuongtrinh | sin(x)", "casio: tichphan | t^2 | 0 | 1", "casio: tohop | 3 | 5"]) assert.equal(parseCommand(bad), null, bad);
  assert.deepEqual(parseCommand("casio: tichphan | x^2 | 0 | 2"), { kind: "casio", tool: "tichphan", args: ["x^2", "0", "2"] });
});
