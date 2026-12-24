import { parseExpr, parseFunction, type Ast } from "./expr.ts";

/**
 * Chuỗi phím cho Casio fx-580VN X, theo Hướng dẫn sử dụng chính thức:
 * https://support.casio.com/global/vi/fx/manual/fx-580VNX_VI/
 * Phím do mã sinh ra, AI chỉ chọn loại phép tính, nên không có chuyện AI nhớ nhầm phím.
 */
export const MODEL = "fx-580VN X";
/** `as`: chữ vàng hoặc đỏ in phía trên phím, dùng sau SHIFT hoặc ALPHA. */
export type Press = { key: string; as?: string };
export type CasioStep = { note: string; keys: Press[] };
export type CasioGuide = { title: string; steps: CasioStep[]; screen: string };

const k = (...keys: string[]): Press[] => keys.map((key) => ({ key }));
const shift = (key: string, as: string): Press[] => [{ key: "SHIFT" }, { key, as }];
const alpha = (key: string, as: string): Press[] => [{ key: "ALPHA" }, { key, as }];
const RIGHT = "▶", DOWN = "▼";
const optn = (...rest: Press[]) => [...k("OPTN"), ...rest];

const number = (v: string): Press[] => (v.startsWith("-") ? [...k("(−)"), ...k(v.slice(1))] : k(v));
const level = (n: Ast): number => (n.op === "+" || n.op === "-" || n.op === "neg" ? 1 : n.op === "*" ? 2 : n.op === "^" ? 3 : 4);
const wrap = (n: Ast, need: number): Press[] => (level(n) < need ? [...k("("), ...type(n), ...k(")")] : type(n));

/** Nhập biểu thức ở chế độ sách giáo khoa (MathI): thoát khỏi ô mũ, phân số, căn bằng phím ▶. */
function type(n: Ast): Press[] {
  switch (n.op) {
    case "num": return k(n.v);
    case "name":
      if (n.v === "x") return k("x");
      if (n.v === "e") return alpha("×10ˣ", "e");
      if (n.v === "pi") return shift("×10ˣ", "π");
      throw new Error("Máy chỉ nhập được biến x");
    case "neg": return [...k("(−)"), ...wrap(n.a, 2)];
    case "+": return [...type(n.a), ...k("+"), ...wrap(n.b, 2)];
    case "-": return [...type(n.a), ...k("−"), ...wrap(n.b, 2)];
    case "/": return [...k("▭/▭"), ...type(n.a), ...k(DOWN), ...type(n.b), ...k(RIGHT)];
    case "*": {
      const right = wrap(n.b, 2);
      return [...wrap(n.a, 2), ...(/^[\d(▭]/.test(right[0].key) && right[0].key !== "(" ? k("×") : []), ...right];
    }
    case "^": {
      if (n.a.op === "name" && n.a.v === "e") return [...shift("ln", "eˣ"), ...type(n.b), ...k(RIGHT)];
      const base = n.a.op === "num" || n.a.op === "name" ? type(n.a) : [...k("("), ...type(n.a), ...k(")")];
      return n.b.op === "num" && n.b.v === "2" ? [...base, ...k("x²")] : [...base, ...k("xⁿ"), ...type(n.b), ...k(RIGHT)];
    }
    case "call":
      if (n.fn === "sqrt") return [...k("√"), ...type(n.a), ...k(RIGHT)];
      if (n.fn === "abs") return [...shift("(", "Abs"), ...type(n.a), ...k(RIGHT)];
      if (n.fn === "exp") return [...shift("ln", "eˣ"), ...type(n.a), ...k(RIGHT)];
      if (n.fn === "log") return [...shift("(−)", "log"), ...type(n.a), ...k(")")];
      return [...k(n.fn), ...type(n.a), ...k(")")];
  }
}

/** Con trỏ đang ở trong ô mũ hay phân số thì bấm = vẫn tính, nên bỏ các phím ▶ thừa ngay trước đó. */
function equals(keys: Press[]): Press[] {
  const out = [...keys];
  while (out.at(-1)?.key === RIGHT) out.pop();
  return [...out, ...k("=")];
}

const hasTrig = (n: Ast): boolean => (n.op === "call" && ["sin", "cos", "tan"].includes(n.fn)) || ("a" in n && hasTrig(n.a)) || ("b" in n && hasTrig(n.b));
const radian: CasioStep = { note: "Có sin, cos, tan nên đổi máy sang radian", keys: [...shift("MENU", "SETUP"), ...k("2", "2")] };
const calculate: CasioStep = { note: "Vào màn hình tính thường", keys: k("MENU", "1") };

/** Hệ số của đa thức theo bậc tăng dần, hoặc null nếu không phải đa thức. */
function polynomial(n: Ast): number[] | null {
  const mul = (p: number[], q: number[]) => { const out = Array<number>(p.length + q.length - 1).fill(0); p.forEach((a, i) => q.forEach((b, j) => { out[i + j] += a * b; })); return out; };
  const add = (p: number[], q: number[], s: number) => Array.from({ length: Math.max(p.length, q.length) }, (_, i) => (p[i] ?? 0) + s * (q[i] ?? 0));
  if (n.op === "num" || n.op === "name") return n.op === "num" ? [Number(n.v)] : n.v === "x" ? [0, 1] : null;
  if (n.op === "call") return null;
  const a = polynomial(n.a);
  if (!a) return null;
  if (n.op === "neg") return a.map((v) => -v);
  const b = polynomial(n.b);
  if (!b) return null;
  if (n.op === "+" || n.op === "-") return add(a, b, n.op === "+" ? 1 : -1);
  if (n.op === "*") return mul(a, b);
  if (b.length !== 1) return null;
  if (n.op === "/") return b[0] ? a.map((v) => v / b[0]) : null;
  if (!Number.isInteger(b[0]) || b[0] < 0 || b[0] > 6) return null;
  return Array.from({ length: b[0] }).reduce<number[]>((p) => mul(p, a), [1]);
}

/** Nghiệm thực bằng phép lặp Durand–Kerner. */
function realRoots(c: number[]): number[] {
  const lead = c.at(-1)!, m = c.map((v) => v / lead), n = m.length - 1;
  let z = Array.from({ length: n }, (_, i) => { const t = (2 * Math.PI * i) / n + 0.4; return [Math.cos(t) * 1.3, Math.sin(t) * 1.3]; });
  const times = ([a, b]: number[], [x, y]: number[]) => [a * x - b * y, a * y + b * x];
  for (let k = 0; k < 400; k++) z = z.map((r, i) => {
    let p = [1, 0];
    for (let j = n - 1; j >= 0; j--) { p = times(p, r); p[0] += m[j]; }
    let q = [1, 0];
    z.forEach((s, j) => { if (j !== i) q = times(q, [r[0] - s[0], r[1] - s[1]]); });
    const d = q[0] ** 2 + q[1] ** 2 || 1e-30;
    return [r[0] - (p[0] * q[0] + p[1] * q[1]) / d, r[1] - (p[1] * q[0] - p[0] * q[1]) / d];
  });
  const real = z.filter((r) => Math.abs(r[1]) < 1e-4).map((r) => r[0]).sort((a, b) => a - b);
  return real.filter((r, i) => !i || r - real[i - 1] > 1e-3);
}

/** Số máy hiện ra: số nguyên, phân số mẫu nhỏ, hoặc số thập phân. */
export function shown(v: number, tolerance = 1e-8): string {
  const text = (n: number) => String(n).replace(".", ",").replace("-", "−");
  if (Math.abs(v - Math.round(v)) < tolerance) return text(Math.round(v) || 0);
  const decimal = text(Number(v.toPrecision(7)));
  for (let q = 2; q <= 60; q++) if (Math.abs(v * q - Math.round(v * q)) < tolerance * q) return [2, 4, 5, 8, 10, 20, 25, 40, 50].includes(q) ? `${text(Math.round(v * q))}/${q} = ${decimal}` : `${text(Math.round(v * q))}/${q} ≈ ${decimal}`;
  return `≈ ${decimal}`;
}

function integrate(f: (x: number) => number, a: number, b: number): number {
  // Quy tắc điểm giữa kết hợp ngoại suy, không chạm hai cận nên chịu được hàm không xác định ở mép.
  const middle = (n: number) => { const h = (b - a) / n; let s = 0; for (let i = 0; i < n; i++) s += f(a + (i + 0.5) * h); return s * h; };
  const [p, q, r] = [middle(1000), middle(2000), middle(4000)];
  const [u, v] = [(4 * q - p) / 3, (4 * r - q) / 3];
  return (16 * v - u) / 15;
}

const list = (s: string) => s.replace(/[()[\]]/g, "").split(";").map((v) => {
  const n = parseExpr(v).value({});
  if (!Number.isFinite(n) || String(Math.abs(n)).length > 10) throw new Error("Không phải số nhập được");
  return n;
});
const enter = (values: number[]) => values.flatMap((v) => [...number(String(v)), ...k("=")]);

/** Dựng hướng dẫn cho một phép tính; ném lỗi nếu máy không làm được. */
export function casioGuide(tool: string, args: string[]): CasioGuide {
  const need = (n: number) => { if (args.length !== n || args.some((a) => !a)) throw new Error("Thiếu dữ kiện"); };
  const f = () => parseFunction(args[0]);
  const at = (i: number) => { const e = parseExpr(args[i]); const v = e.value({}); if (!Number.isFinite(v)) throw new Error("Không phải số"); return { keys: type(e.ast), v }; };
  switch (tool) {
    case "tichphan": {
      need(3);
      const g = f(), a = at(1), b = at(2), v = integrate((x) => g.value({ x }), a.v, b.v);
      return { title: "Tính tích phân", steps: [calculate, ...(hasTrig(g.ast) ? [radian] : []),
        { note: "Mở ô tích phân, nhập hàm số", keys: [...k("∫"), ...type(g.ast)] },
        { note: "Sang ô cận dưới", keys: [...k(RIGHT), ...a.keys] },
        { note: "Sang ô cận trên rồi tính", keys: equals([...k(RIGHT), ...b.keys]) }], screen: Number.isFinite(v) ? shown(v) : "" };
    }
    case "daoham": {
      need(2);
      const g = f(), a = at(1), h = 1e-4, v = (8 * (g.value({ x: a.v + h }) - g.value({ x: a.v - h })) - (g.value({ x: a.v + 2 * h }) - g.value({ x: a.v - 2 * h }))) / (12 * h);
      return { title: "Tính đạo hàm tại một điểm", steps: [calculate, ...(hasTrig(g.ast) ? [radian] : []),
        { note: "Mở ô đạo hàm, nhập hàm số", keys: [...shift("∫", "d/dx"), ...type(g.ast)] },
        { note: "Sang ô x rồi tính", keys: equals([...k(RIGHT), ...a.keys]) }], screen: Number.isFinite(v) ? shown(v, 1e-7) : "" };
    }
    case "giatri": {
      need(2);
      const g = f(), a = at(1), v = g.value({ x: a.v });
      return { title: "Thay số vào hàm bằng CALC", steps: [calculate, ...(hasTrig(g.ast) ? [radian] : []),
        { note: "Nhập hàm số", keys: type(g.ast) }, { note: "Bấm CALC, nhập x rồi tính", keys: [...k("CALC"), ...equals(a.keys), ...k("=")] }], screen: Number.isFinite(v) ? shown(v) : "Máy báo lỗi vì hàm không xác định tại điểm này" };
    }
    case "phuongtrinh": {
      need(1);
      const c = polynomial(parseFunction(args[0].replace(/=\s*0\s*$/, "")).ast)?.map((v) => Math.round(v * 1e9) / 1e9);
      while (c && c.length > 1 && !c.at(-1)) c.pop();
      const degree = (c?.length ?? 0) - 1;
      if (!c || degree < 2 || degree > 4 || c.some((v) => String(Math.abs(v)).length > 9)) throw new Error("Chỉ giải phương trình bậc 2 đến 4");
      const roots = realRoots(c), complex = roots.length < degree;
      return { title: `Giải phương trình bậc ${degree}`, steps: [
        { note: `Chọn phương trình đa thức bậc ${degree}`, keys: k("MENU", "9", "2", String(degree)) },
        { note: "Nhập hệ số từ bậc cao xuống, thiếu bậc nào nhập 0", keys: enter([...c].reverse()) },
        { note: "Xem nghiệm, bấm ▼ để sang nghiệm tiếp theo", keys: k("=", DOWN) }],
        screen: `${roots.length ? roots.map((r) => `x = ${shown(r, 1e-6)}`).join(";  ") : "Không có nghiệm thực"}${complex ? ". Nghiệm lặp chỉ hiện một lần; nghiệm có chữ i thì bỏ" : ""}` };
    }
    case "solve": {
      need(2);
      const g = parseFunction(args[0].replace(/=\s*0\s*$/, "")), a = at(1);
      let x: number = a.v;
      for (let i = 0; i < 60; i++) { const h = 1e-6 * Math.max(1, Math.abs(x)), d = (g.value({ x: x + h }) - g.value({ x: x - h })) / (2 * h); if (!d) break; x -= g.value({ x }) / d; }
      return { title: "Dò một nghiệm bằng SOLVE", steps: [calculate, ...(hasTrig(g.ast) ? [radian] : []),
        { note: "Nhập phương trình, dấu = là ALPHA CALC", keys: [...type(g.ast), ...alpha("CALC", "="), ...k("0")] },
        { note: "Bấm SOLVE, nhập số gần nghiệm rồi tính", keys: [...shift("CALC", "SOLVE"), ...equals(a.keys), ...k("=")] }],
        screen: Number.isFinite(x) && Math.abs(g.value({ x })) < 1e-9 ? `x ${shown(x, 1e-9).startsWith("≈") ? "" : "= "}${shown(x, 1e-9)}. Đổi số bắt đầu để dò nghiệm khác` : "Đổi số bắt đầu để dò các nghiệm khác" };
    }
    case "bang": {
      need(4);
      const g = f(), a = at(1), b = at(2), s = at(3), rows = Math.floor((b.v - a.v) / s.v + 1e-9) + 1;
      if (!(s.v > 0) || !(b.v > a.v) || rows > 30) throw new Error("Bảng tối đa 30 dòng");
      return { title: "Lập bảng giá trị", steps: [...(hasTrig(g.ast) ? [radian] : []),
        { note: "Vào chế độ bảng, nhập f(x)", keys: [...k("MENU", "8"), ...equals(type(g.ast))] },
        { note: "Máy hỏi g(x), không dùng thì bỏ qua", keys: k("=") },
        { note: "Nhập Start, End, Step", keys: [...equals(a.keys), ...equals(b.keys), ...equals(s.keys), ...k("=")] }],
        screen: `Bảng ${rows} dòng, từ f(${shown(a.v).split(" ")[0]}) ${shown(g.value({ x: a.v })).replace(/^(?!≈)/, "= ")}. Bấm ▼ để xem tiếp` };
    }
    case "vohuong": case "cohuong": {
      need(2);
      const u = list(args[0]), v = list(args[1]);
      if (u.length !== 3 || v.length !== 3) throw new Error("Cần vectơ ba tọa độ");
      const dot = tool === "vohuong";
      const result = dot ? shown(u[0] * v[0] + u[1] * v[1] + u[2] * v[2]) : `(${[u[1] * v[2] - u[2] * v[1], u[2] * v[0] - u[0] * v[2], u[0] * v[1] - u[1] * v[0]].map((n) => shown(n)).join("; ")})`;
      const A = optn({ key: "3", as: "VctA" }), B = optn({ key: "4", as: "VctB" });
      return { title: dot ? "Tính tích vô hướng" : "Tính tích có hướng", steps: [
        { note: "Vào chế độ vectơ, chọn VctA, 3 chiều, nhập tọa độ", keys: [...k("MENU", "5"), { key: "1", as: "VctA" }, { key: "3", as: "3 chiều" }, ...enter(u)] },
        { note: "Tạo VctB, 3 chiều, nhập tọa độ", keys: [...optn({ key: "1", as: "Define" }), { key: "2", as: "VctB" }, { key: "3", as: "3 chiều" }, ...enter(v)] },
        { note: dot ? "Tính VctA • VctB" : "Tính VctA × VctB", keys: [...k("AC"), ...A, ...(dot ? optn({ key: DOWN }, { key: "2", as: "•" }) : k("×")), ...B, ...k("=")] }], screen: result };
    }
    case "tohop": case "chinhhop": {
      need(2);
      const n = at(0).v, r = at(1).v;
      if (![n, r].every(Number.isInteger) || r < 0 || r > n || n > 200) throw new Error("Cần hai số nguyên hợp lệ");
      let v = 1;
      for (let i = 0; i < r; i++) v = tool === "tohop" ? (v * (n - i)) / (i + 1) : v * (n - i);
      return { title: tool === "tohop" ? `Tính tổ hợp chập ${r} của ${n}` : `Tính chỉnh hợp chập ${r} của ${n}`, steps: [calculate,
        { note: tool === "tohop" ? "nCr là SHIFT rồi phím chia" : "nPr là SHIFT rồi phím nhân", keys: [...k(String(n)), ...(tool === "tohop" ? shift("÷", "nCr") : shift("×", "nPr")), ...k(String(r), "=")] }], screen: shown(v) };
    }
    case "thongke": {
      need(2);
      const xs = list(args[0]), ns = list(args[1]);
      if (xs.length !== ns.length || xs.length < 2 || xs.length > 20 || !ns.every((n) => Number.isInteger(n) && n >= 0)) throw new Error("Giá trị và tần số phải cùng số lượng");
      const n = ns.reduce((s, v) => s + v, 0), mean = xs.reduce((s, x, i) => s + x * ns[i], 0) / n, variance = xs.reduce((s, x, i) => s + ns[i] * (x - mean) ** 2, 0) / n;
      if (!n) throw new Error("Mẫu trống");
      return { title: "Tính trung bình, phương sai, độ lệch chuẩn", steps: [
        { note: "Bật cột tần số, chỉ làm một lần", keys: [...shift("MENU", "SETUP"), ...k(DOWN, "3", "1")] },
        { note: "Vào thống kê một biến", keys: k("MENU", "6", "1") },
        { note: "Nhập cột giá trị (nhóm thì lấy giá trị đại diện)", keys: enter(xs) },
        { note: "Sang cột Freq, nhập tần số", keys: [...k(DOWN, RIGHT), ...enter(ns)] },
        { note: "Xem kết quả, bấm ▼ để xem tiếp", keys: optn({ key: "3", as: "1-Variable Calc" }) }],
        screen: `Trung bình x̅ ${shown(mean).replace(/^(?!≈)/, "= ")};  σ²x ${shown(variance).replace(/^(?!≈)/, "= ")} là phương sai;  σx ${shown(Math.sqrt(variance)).replace(/^(?!≈)/, "= ")} là độ lệch chuẩn` };
    }
  }
  throw new Error("Không có hướng dẫn cho phép này");
}
