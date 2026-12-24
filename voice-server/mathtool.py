"""Công cụ toán: nhận một yêu cầu JSON ở stdin, trả JSON ở stdout. Trang web gọi mỗi lần một tiến trình có giới hạn giờ.

Biểu thức đến từ AI nên được dựng lại từ cây cú pháp với danh sách cho phép, không dùng eval hay sympify.
"""
import ast
import json
import operator
import sys

import sympy as sp

NAMES = {c: sp.Symbol(c, real=True) for c in "abcdfghijklmnopqrstuvwxyzABCDFGHIJKLMNOPQRSTUVWXYZ"}
NAMES |= {"pi": sp.pi, "E": sp.E, "oo": sp.oo}
CALLS = {"sin": sp.sin, "cos": sp.cos, "tan": sp.tan, "log": sp.log, "exp": sp.exp, "sqrt": sp.sqrt, "Abs": sp.Abs}
BINARY = {ast.Add: operator.add, ast.Sub: operator.sub, ast.Mult: operator.mul, ast.Div: operator.truediv, ast.Pow: operator.pow}
x = NAMES["x"]


def build(source: str):
    def walk(n):
        if isinstance(n, ast.BinOp) and type(n.op) in BINARY:
            a, b = walk(n.left), walk(n.right)
            if isinstance(n.op, ast.Pow) and b.is_number and abs(b) > 200:
                raise ValueError("số mũ quá lớn")
            return BINARY[type(n.op)](a, b)
        if isinstance(n, ast.UnaryOp) and isinstance(n.op, ast.USub):
            return -walk(n.operand)
        if isinstance(n, ast.Name) and n.id in NAMES:
            return NAMES[n.id]
        if isinstance(n, ast.Call) and isinstance(n.func, ast.Name) and not n.keywords and len(n.args) == 1:
            if n.func.id in ("Integer", "Rational") and isinstance(n.args[0], ast.Constant):
                return sp.Rational(str(n.args[0].value))
            if n.func.id in CALLS:
                return CALLS[n.func.id](walk(n.args[0]))
        raise ValueError("biểu thức không được phép")

    return walk(ast.parse(source, mode="eval").body)


def same(a, b) -> bool:
    d = a - b
    if d == 0:
        return True
    if d.free_symbols:
        if sp.simplify(d) == 0:
            return True
        # simplify không phải lúc nào cũng rút gọn hết, nên thử thêm bằng số.
        probes = [sp.Rational(3, 7), sp.Rational(11, 8), sp.Rational(23, 9)]
        try:
            return all(abs(complex(d.subs({s: p + i for i, s in enumerate(sorted(d.free_symbols, key=str))}).evalf(30))) < 1e-9 for p in probes)
        except TypeError:
            return False
    if a.is_infinite or b.is_infinite:
        return a == b
    return abs(complex(sp.N(d, 30))) < 1e-9 * max(1, abs(complex(sp.N(b, 30))))


def integral(f, a, b):
    exact = sp.integrate(f, (x, a, b))
    return exact if not exact.has(sp.Integral) else sp.Integral(f, (x, a, b)).evalf(20)


def critical(f, domain):
    zeros = sp.solveset(sp.diff(f, x), x, domain)
    if zeros is sp.S.EmptySet:
        return []
    if not isinstance(zeros, sp.FiniteSet):
        raise ValueError("không giải được đạo hàm")
    return sorted(zeros, key=lambda r: float(r))


def extreme(f, a, b, pick):
    inside = [r for r in critical(f, sp.Interval(a, b)) if a <= r <= b]
    if sp.singularities(f, x, sp.Interval(a, b)) != sp.S.EmptySet:
        raise ValueError("hàm không liên tục trên đoạn")
    return pick([f.subs(x, p) for p in [a, b, *inside]], key=lambda v: float(v))


def check(c: dict) -> dict:
    kind, args = c["kind"], [build(a) for a in c["args"]]
    claimed = [build(v) for v in c["claimed"]]
    if kind == "tichphan":
        actual = [integral(*args)]
    elif kind == "giatri":
        actual = [args[0]]
    elif kind == "daoham":
        actual = [sp.diff(args[0], x)]
    elif kind == "nguyenham":
        ok = same(sp.diff(claimed[0], x), args[0])
        return {"ok": ok, "actual": "" if ok else sp.sstr(sp.integrate(args[0], x))}
    elif kind == "gioihan":
        actual = [sp.limit(args[0], x, args[1])]
    elif kind in ("max", "min"):
        actual = [extreme(*args, max if kind == "max" else min)]
    elif kind == "nghiem":
        roots = sp.solveset(args[0], x, sp.S.Reals)
        if not (roots is sp.S.EmptySet or isinstance(roots, sp.FiniteSet)):
            raise ValueError("không liệt kê được nghiệm")
        actual = list(roots)
        ok = len(actual) == len(claimed) and all(any(same(a, b) for b in claimed) for a in actual)
        return {"ok": ok, "actual": "; ".join(map(sp.sstr, actual)) or "vô nghiệm"}
    else:
        raise ValueError("loại kiểm tra lạ")
    return {"ok": len(claimed) == 1 and same(actual[0], claimed[0]), "actual": sp.sstr(sp.nsimplify(actual[0]) if actual[0].is_Rational else actual[0])}


def variation(source: str) -> dict:
    f = build(source)
    df = sp.simplify(sp.diff(f, x))
    domain = sp.calculus.util.continuous_domain(f, x, sp.S.Reals)
    pieces = list(domain.args) if isinstance(domain, sp.Union) else [domain]
    if not all(isinstance(p, sp.Interval) for p in pieces) or len(pieces) > 4:
        raise ValueError("tập xác định quá phức tạp")
    pieces.sort(key=lambda p: float(p.start))
    tex = lambda e: sp.latex(e).replace("\\log", "\\ln")
    columns = []
    for p in pieces:
        marks = [r for r in critical(f, p) if p.start < r < p.end]
        if len(marks) > 5:
            raise ValueError("quá nhiều cực trị")
        edges = [p.start, *marks, p.end]
        cells = []
        for i, e in enumerate(edges):
            if i == 0 and (p.left_open or not e.is_finite):
                value = sp.limit(f, x, e, "+")
            elif i == len(edges) - 1 and (p.right_open or not e.is_finite):
                value = sp.limit(f, x, e, "-")
            else:
                value = sp.simplify(f.subs(x, e))
            if not (value.is_number or value in (sp.oo, -sp.oo)) or value is sp.nan:
                raise ValueError("không tính được giới hạn")
            cells.append({"x": tex(e), "y": tex(value), "zero": 0 < i < len(edges) - 1})
        signs = []
        for a, b in zip(edges, edges[1:]):
            middle = (a + b) / 2 if a.is_finite and b.is_finite else a + 1 if a.is_finite else b - 1 if b.is_finite else sp.Integer(0)
            signs.append(1 if sp.N(df.subs(x, middle)) > 0 else -1)
        columns.append({"cells": cells, "signs": signs})
    return {"derivative": tex(sp.factor(df)), "pieces": columns}


def main() -> None:
    request = json.load(sys.stdin)
    if request["op"] == "variation":
        try:
            print(json.dumps(variation(request["f"])))
        except Exception as error:
            print(json.dumps({"error": str(error)}))
        return
    results = []
    for c in request["checks"]:
        try:
            results.append(check(c))
        except Exception as error:
            results.append({"ok": None, "actual": str(error)})
    print(json.dumps(results))


if __name__ == "__main__":
    main()
