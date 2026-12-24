import assert from "node:assert/strict";
import { execFileSync } from "node:child_process";
import { test } from "node:test";
import { BeatSplitter, parseCommand, spokenOnly } from "../lib/board.ts";
import { parseAnswer } from "../lib/exam.ts";
import { parseExpr } from "../lib/expr.ts";

test("biểu thức: ưu tiên phép tính, nhân ngầm, hàm", () => {
  const v = (s: string, x = 2) => parseExpr(s).value({ x });
  assert.equal(v("-x^2"), -4); assert.equal(v("2x(x+1)"), 12); assert.equal(v("2^-1"), 0.5); assert.equal(v("x^3-3*x^2+2"), -2);
  assert.ok(Math.abs(v("xe^x") - 2 * Math.exp(2)) < 1e-9); assert.equal(v("sqrt(x+2)/2"), 1); assert.equal(v("ln(e)"), 1);
  for (const bad of ["x+", "(x", "x;y", "x)"]) assert.throws(() => parseExpr(bad));
});

test("lệnh vẽ hợp lệ và lệnh hỏng", () => {
  assert.deepEqual(parseCommand("dothi: x^2; 2*x | tu=-1 | den=3 | to=0,2 | diem=1,1"), { kind: "graph", curves: ["x^2", "2*x"], from: -1, to: 3, shade: [0, 2], points: [[1, 1]] });
  const auto = parseCommand("dothi: x^2; 2*x | tu=-1 | den=3 | to");
  assert.deepEqual(auto?.kind === "graph" && auto.shade, [0, 2]);
  const space = parseCommand("oxyz: A(1;2;-1); B(3;0;1); vecto AB; matphang x-y+z=1");
  assert.ok(space?.kind === "space" && space.objects.length === 4);
  assert.deepEqual(space.objects[3], { type: "plane", normal: [1, -1, 1], d: -1, label: "x-y+z=1" });
  for (const bad of ["dothi: fetch(1)", "oxyz: vecto CD", "oxyz: matphang x*y=1", "xoa: het", "dothi: x | tu=3 | den=1"]) assert.equal(parseCommand(bad), null, bad);
});

test("tách lệnh và câu theo đúng thứ tự khi stream từng ký tự", () => {
  const s = new BeatSplitter();
  const source = "Được chứ. <<viet: a < b>>Ta có $a < b$ nhé. <<sai>>Em thử xem? <<viet: c";
  const beats = [...source].flatMap((c) => s.push(c)).concat(s.flush());
  assert.deepEqual(beats, [{ say: "Được chứ." }, { draw: { kind: "write", tex: "a < b" } }, { say: "Ta có $a < b$ nhé." }, { say: "Em thử xem?" }]);
  assert.equal(spokenOnly(source), "Được chứ. Ta có $a < b$ nhé. Em thử xem?");
});

test("đọc đáp số em gõ", () => {
  assert.equal(parseAnswer("1/4"), 0.25); assert.equal(parseAnswer("-2,5"), -2.5); assert.equal(parseAnswer("abc"), null);
});

function tool(request: object) {
  return JSON.parse(execFileSync("voice-server/.venv/bin/python", ["voice-server/mathtool.py"], { input: JSON.stringify(request), encoding: "utf8" }));
}
const py = (s: string) => parseExpr(s).python;

test("công cụ toán bắt được đáp án sai và không chạy mã lạ", () => {
  const c = (kind: string, args: string[], claimed: string[]) => ({ kind, args: args.map(py), claimed: claimed.map(py) });
  const out = tool({ op: "check", checks: [
    c("tichphan", ["x*e^x", "0", "1"], ["1"]), c("tichphan", ["x*e^x", "0", "1"], ["2"]), c("nghiem", ["x^2-3x+2"], ["2", "1"]), c("nghiem", ["x^2-3x+2"], ["1"]),
    c("max", ["x+4/x", "1", "3"], ["5"]), c("daoham", ["x^3"], ["3x^2"]), c("nguyenham", ["2x+cos(x)"], ["x^2+sin(x)"]), c("gioihan", ["(2x-1)/(x+3)", "oo"], ["2"]), c("giatri", ["0.1+0.2"], ["0.3"]),
    { kind: "giatri", args: ["__import__('os').getpid()"], claimed: ["Integer(1)"] }] });
  assert.deepEqual(out.map((r: { ok: boolean }) => r.ok), [true, false, true, false, true, true, true, true, true, null]);
});

test("bảng biến thiên", () => {
  const cubic = tool({ op: "variation", f: py("x^3-3x^2+2") });
  assert.deepEqual(cubic.pieces, [{ cells: [{ x: "-\\infty", y: "-\\infty", zero: false }, { x: "0", y: "2", zero: true }, { x: "2", y: "-2", zero: true }, { x: "\\infty", y: "\\infty", zero: false }], signs: [1, -1, 1] }]);
  const ratio = tool({ op: "variation", f: py("(2x-1)/(x+3)") });
  assert.deepEqual(ratio.pieces.map((p: { signs: number[]; cells: { y: string }[] }) => [p.signs, p.cells.map((c) => c.y)]), [[[1], ["2", "\\infty"]], [[1], ["-\\infty", "2"]]]);
});
