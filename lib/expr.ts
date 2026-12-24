/** Biểu thức toán do AI viết ra: chỉ hiểu số, biến, phép tính và vài hàm quen thuộc; không bao giờ chạy như mã lệnh. */
export type Env = Record<string, number>;
export type Ast =
  | { op: "num"; v: string }
  | { op: "name"; v: string }
  | { op: "neg"; a: Ast }
  | { op: "call"; fn: string; a: Ast }
  | { op: "+"; a: Ast; b: Ast }
  | { op: "-"; a: Ast; b: Ast }
  | { op: "*"; a: Ast; b: Ast }
  | { op: "/"; a: Ast; b: Ast }
  | { op: "^"; a: Ast; b: Ast };
export type Expr = { ast: Ast; value(env: Env): number; python: string; tex: string; vars: Set<string> };

const FUNCS: Record<string, [(x: number) => number, string]> = {
  sin: [Math.sin, "sin"], cos: [Math.cos, "cos"], tan: [Math.tan, "tan"], ln: [Math.log, "log"], log: [Math.log10, "log10"],
  exp: [Math.exp, "exp"], sqrt: [Math.sqrt, "sqrt"], abs: [Math.abs, "Abs"],
};
const CONSTS: Record<string, [number, string]> = { pi: [Math.PI, "pi"], e: [Math.E, "E"], oo: [Infinity, "oo"] };

export function parseExpr(source: string): Expr {
  const src = source.replace(/\*\*/g, "^").replace(/[−–]/g, "-").replace(/[·×]/g, "*").replace(/π/g, "pi").replace(/∞/g, "oo").replace(/(\d),(\d)/g, "$1.$2");
  if (src.length > 200) throw new Error("Biểu thức quá dài");
  const tokens = src.match(/\d+(?:\.\d+)?|sqrt|sin|cos|tan|exp|abs|log|ln|pi|oo|[a-z]|[-+*/^()]|\S/gi) ?? [];
  const vars = new Set<string>();
  let i = 0;
  /** `p`: độ ưu tiên, để chỉ thêm ngoặc khi cần lúc viết ra LaTeX. */
  type Node = { f: (env: Env) => number; py: string; tex: string; p: number; ast: Ast };
  const wrap = (n: Node, p: number) => (n.p < p ? `\\left(${n.tex}\\right)` : n.tex);
  const eat = (t: string) => (tokens[i] === t ? (i++, true) : false);

  function sum(): Node {
    let a = product();
    for (;;) {
      if (eat("+")) { const l = a, r = product(); a = { f: (v) => l.f(v) + r.f(v), py: `(${l.py}+${r.py})`, tex: `${l.tex} + ${wrap(r, 1.5)}`, p: 1, ast: { op: "+", a: l.ast, b: r.ast } }; }
      else if (eat("-")) { const l = a, r = product(); a = { f: (v) => l.f(v) - r.f(v), py: `(${l.py}-${r.py})`, tex: `${l.tex} - ${wrap(r, 1.5)}`, p: 1, ast: { op: "-", a: l.ast, b: r.ast } }; }
      else return a;
    }
  }
  function product(): Node {
    let a = unary();
    for (;;) {
      const l = a;
      if (eat("/")) { const r = unary(); a = { f: (v) => l.f(v) / r.f(v), py: `(${l.py}/${r.py})`, tex: `\\frac{${l.tex}}{${r.tex}}`, p: 4, ast: { op: "/", a: l.ast, b: r.ast } }; }
      else if (eat("*") || (tokens[i] !== undefined && /^[a-z0-9(]/i.test(tokens[i]))) { const r = unary(); a = { f: (v) => l.f(v) * r.f(v), py: `(${l.py}*${r.py})`, tex: `${wrap(l, 2)}${/^[-\d]/.test(r.tex) ? " \\cdot " : ""}${wrap(r, 2)}`, p: 2, ast: { op: "*", a: l.ast, b: r.ast } }; }
      else return a;
    }
  }
  function unary(): Node {
    if (eat("-")) { const r = unary(); return { f: (v) => -r.f(v), py: `(-${r.py})`, tex: `-${wrap(r, 2)}`, p: 1.8, ast: { op: "neg", a: r.ast } }; }
    if (eat("+")) return unary();
    return power();
  }
  function power(): Node {
    const base = atom();
    if (!eat("^")) return base;
    const up = unary();
    return { f: (v) => base.f(v) ** up.f(v), py: `(${base.py}**${up.py})`, tex: `${wrap(base, 4)}^{${up.tex}}`, p: 3, ast: { op: "^", a: base.ast, b: up.ast } };
  }
  function atom(): Node {
    const t = tokens[i++];
    if (t === undefined) throw new Error("Biểu thức thiếu vế");
    if (t === "(") { const inside = sum(); if (!eat(")")) throw new Error("Thiếu dấu ngoặc"); return inside; }
    // Rational giữ 0.1 đúng là 1/10 khi kiểm tra bằng SymPy.
    if (/^\d/.test(t)) return { f: () => Number(t), py: t.includes(".") ? `Rational('${t}')` : `Integer(${t})`, tex: t.replace(".", "{,}"), p: 4, ast: { op: "num", v: t } };
    if (Object.hasOwn(FUNCS, t)) {
      const [fn, py] = FUNCS[t];
      const arg = tokens[i] === "(" ? atom() : unary();
      return { f: (v) => fn(arg.f(v)), py: py === "log10" ? `(log(${arg.py})/log(10))` : `${py}(${arg.py})`, tex: t === "sqrt" ? `\\sqrt{${arg.tex}}` : t === "abs" ? `\\left|${arg.tex}\\right|` : t === "exp" ? `e^{${arg.tex}}` : `\\${t} ${wrap(arg, 3)}`, p: t === "sqrt" || t === "abs" ? 4 : 2.5, ast: { op: "call", fn: t, a: arg.ast } };
    }
    if (Object.hasOwn(CONSTS, t)) return { f: () => CONSTS[t][0], py: CONSTS[t][1], tex: { pi: "\\pi", oo: "\\infty", e: "e" }[t]!, p: 4, ast: { op: "name", v: t } };
    if (/^[a-z]$/i.test(t)) { vars.add(t); return { f: (v) => v[t] ?? NaN, py: t, tex: t, p: 4, ast: { op: "name", v: t } }; }
    throw new Error(`Không hiểu ký hiệu ${t}`);
  }

  const root = sum();
  if (i < tokens.length) throw new Error(`Thừa ký hiệu ${tokens[i]}`);
  return { ast: root.ast, value: root.f, python: root.py, tex: root.tex, vars };
}

/** Biểu thức một biến x, hoặc hằng số. */
export function parseFunction(source: string): Expr {
  const expr = parseExpr(source.replace(/^\s*(?:y|f\s*\(\s*x\s*\))\s*=/i, ""));
  if ([...expr.vars].some((v) => v !== "x")) throw new Error("Chỉ vẽ được hàm một biến x");
  return expr;
}
