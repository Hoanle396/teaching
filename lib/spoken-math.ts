/**
 * Đổi lời giảng có công thức LaTeX trong $...$ thành câu nói tiếng Việt.
 * Lệnh chưa biết được trả về trong `unknown` thay vì bị đọc sai trong im lặng.
 */
export type Spoken = { text: string; unknown: string[] };

const WORDS: Record<string, string> = {
  cdot: "nhân", times: "nhân", div: "chia", pm: "cộng trừ",
  le: "nhỏ hơn hoặc bằng", leq: "nhỏ hơn hoặc bằng", ge: "lớn hơn hoặc bằng", geq: "lớn hơn hoặc bằng",
  lt: "nhỏ hơn", gt: "lớn hơn", ne: "khác", neq: "khác", approx: "xấp xỉ", equiv: "đồng nhất với",
  in: "thuộc", notin: "không thuộc", subset: "là tập con của", cup: "hợp", cap: "giao",
  setminus: "trừ đi tập", emptyset: "tập rỗng", varnothing: "tập rỗng",
  Rightarrow: ", suy ra", implies: ", suy ra", Leftrightarrow: ", tương đương", iff: ", tương đương",
  to: "tiến tới", rightarrow: "tiến tới", infty: "vô cực", perp: "vuông góc với", parallel: "song song với",
  forall: "với mọi", exists: "tồn tại", mid: "với điều kiện", ldots: "vân vân", dots: "vân vân", cdots: "vân vân",
  pi: "pi", alpha: "an pha", beta: "bê ta", gamma: "gam ma", Delta: "đen ta", delta: "đen ta",
  lambda: "lam đa", mu: "muy", sigma: "xích ma", varphi: "phi", phi: "phi", theta: "tê ta", Omega: "ô mê ga",
  sin: "sin", cos: "cô sin", tan: "tang", cot: "cô tang", ln: "lốc nê pe", max: "giá trị lớn nhất", min: "giá trị nhỏ nhất",
  circ: "độ", triangle: "tam giác", angle: "góc",
};
const SILENT = new Set(["left", "right", "big", "Big", "bigg", "Bigg", "displaystyle", "limits", "quad", "qquad", ",", ";", ":", "!", " ", "mathrm{d}"]);
const SYMBOLS: Record<string, string> = {
  "=": "bằng", "<": "nhỏ hơn", ">": "lớn hơn", "+": "cộng", "%": "phần trăm", ",": ",", ";": ",", ":": ":", "/": "phần",
  "∞": "vô cực", "π": "pi", "≤": "nhỏ hơn hoặc bằng", "≥": "lớn hơn hoặc bằng", "≠": "khác", "·": "nhân", "×": "nhân",
};

type Token = { kind: "cmd" | "num" | "id" | "sym"; v: string };

function tokenize(src: string): Token[] {
  const out: Token[] = [];
  const s = src.replace(/(\d)\{,\}(\d)/g, "$1,$2").replace(/\\(?:mathrm|text|rm)\s*\{\s*d\s*\}/g, "d");
  const re = /\\([a-zA-Z]+|.)|(\d+(?:[.,]\d+)?)|([a-zA-Z])|(\s+)|([\s\S])/gu;
  for (const m of s.matchAll(re)) {
    if (m[1] !== undefined) out.push({ kind: "cmd", v: m[1] });
    else if (m[2]) out.push({ kind: "num", v: m[2] });
    else if (m[3]) out.push({ kind: "id", v: m[3] });
    else if (m[5]) out.push({ kind: "sym", v: m[5] });
  }
  return out;
}

const CLOSERS: Record<string, string> = { "(": ")", "[": "]" };

class Reader {
  private i = 0;
  private tokens: Token[];
  readonly unknown: string[];
  constructor(tokens: Token[], unknown: string[]) {
    this.tokens = tokens;
    this.unknown = unknown;
  }

  private peek(offset = 0) { return this.tokens[this.i + offset]; }
  private isSym(v: string, offset = 0) { const t = this.peek(offset); return t?.kind === "sym" && t.v === v; }
  private skipSilent() { while (this.peek()?.kind === "cmd" && SILENT.has(this.peek().v)) this.i++; }

  /** Nội dung một nhóm {...}, hoặc đúng một ký hiệu, như quy tắc của LaTeX. */
  private group(): Token[] {
    this.skipSilent();
    if (!this.isSym("{")) {
      const t = this.tokens[this.i++];
      if (!t) return [];
      return t.kind === "cmd" && this.isSym("{") ? [t, { kind: "sym", v: "{" }, ...this.group(), { kind: "sym", v: "}" }] : [t];
    }
    this.i++;
    return this.until("}", "{");
  }

  /** Lấy token tới dấu đóng tương ứng; dấu đóng được tiêu thụ. */
  private until(close: string, open: string): Token[] {
    const start = this.i;
    for (let depth = 1; this.i < this.tokens.length; this.i++) {
      if (this.isSym(open)) depth++;
      else if (this.isSym(close) && --depth === 0) return this.tokens.slice(start, this.i++);
    }
    return this.tokens.slice(start);
  }

  private say(tokens: Token[]) { return new Reader(tokens, this.unknown).read(); }

  private static simple(tokens: Token[]) {
    const core = tokens.filter((t) => !(t.kind === "sym" && "{}".includes(t.v)));
    const body = core[0]?.kind === "sym" && core[0].v === "-" ? core.slice(1) : core;
    return body.length <= 2 && body.every((t) => t.kind === "num" || t.kind === "id" || (t.kind === "cmd" && t.v === "pi"));
  }

  private bounds() {
    let low: Token[] | undefined, high: Token[] | undefined;
    for (this.skipSilent(); this.isSym("_") || this.isSym("^"); this.skipSilent()) {
      const isLow = this.isSym("_");
      this.i++;
      if (isLow) low = this.group(); else high = this.group();
    }
    return { low, high };
  }

  private script(kind: "^" | "_", afterParens: boolean): string {
    const g = this.group();
    if (kind === "_") return this.say(g);
    if (g.length === 1 && g[0].v === "2") return afterParens ? "tất cả bình phương" : "bình";
    if (g.length === 1 && g[0].v === "circ") return "độ";
    return Reader.simple(g) ? `mũ ${this.say(g)}` : `mũ, ${this.say(g)},`;
  }

  private parens(open: string, prev: Token | undefined): string {
    const start = this.i;
    let close = "";
    let depth = 1;
    for (; this.i < this.tokens.length; this.i++) {
      const t = this.peek();
      if (t.kind !== "sym") continue;
      if (t.v in CLOSERS) depth++;
      else if ((t.v === ")" || t.v === "]") && --depth === 0) { close = t.v; break; }
    }
    const inner = this.tokens.slice(start, this.i).filter((t) => !(t.kind === "cmd" && SILENT.has(t.v)));
    this.i++;
    this.skipSilent();

    const parts: Token[][] = [[]];
    let d = 0;
    for (const t of inner) {
      if (t.kind === "sym" && "([{".includes(t.v)) d++;
      if (t.kind === "sym" && ")]}".includes(t.v)) d--;
      if (t.kind === "sym" && t.v === ";" && d === 0) parts.push([]);
      else parts[parts.length - 1].push(t);
    }
    const said = parts.map((p) => this.say(p));
    const afterPoint = prev?.kind === "id" && /[A-Z]/.test(prev.v);
    if (parts.length === 2 && !afterPoint && !(prev?.kind === "sym" && prev.v === "=")) {
      const name = open === "[" && close === "]" ? "đoạn" : open === "(" && close === ")" ? "khoảng" : "nửa khoảng";
      return `${name} từ ${said[0]} đến ${said[1]}`;
    }
    if (parts.length > 1) return `${afterPoint ? "có tọa độ " : ""}${said.join(", ")}`;

    const scripted = this.isSym("^") || this.isSym("_");
    // f(x), P(A), (P): người giảng không đọc dấu ngoặc.
    const call = prev && (prev.v === "'" || (prev.kind === "id" && /[fghuvFGHPSV]/.test(prev.v)) || (prev.kind === "cmd" && /^(sin|cos|tan|cot|ln)$/.test(prev.v)));
    if (!scripted && (call || (inner.length === 1 && inner[0].kind === "id" && /[A-Z]/.test(inner[0].v)))) return said[0];
    return `mở ngoặc ${said[0]} đóng ngoặc${scripted ? "," : ""}`;
  }

  read(): string {
    const out: string[] = [];
    let prev: Token | undefined;
    while (this.i < this.tokens.length) {
      const t = this.tokens[this.i++];
      let word = "";
      if (t.kind === "num") word = t.v.replace(/[.,]/, " phẩy ");
      else if (t.kind === "id") {
        if (t.v === "d" && this.peek()?.kind === "id" && /[xtuvy]/.test(this.peek().v)) {
          word = `, đê ${this.tokens[this.i++].v}`;
        } else if (t.v === "P" && this.isSym("(")) word = "xác suất của";
        else word = t.v;
      } else if (t.kind === "cmd") word = this.command(t.v);
      else if (t.v === "^" || t.v === "_") word = this.script(t.v, prev?.v === "(");
      else if (t.v === "-" || t.v === "−" || t.v === "+") {
        const unary = !prev || (prev.kind === "sym" && "=<>,;:+-−&/".includes(prev.v)) ||
          (prev.kind === "cmd" && ["le", "leq", "ge", "geq", "ne", "neq", "to", "in", "Rightarrow", "Leftrightarrow", "cdot", "times"].includes(prev.v));
        word = t.v === "+" ? (unary ? "dương" : "cộng") : unary ? "âm" : "trừ";
      } else if (t.v === "'") {
        let n = 1;
        while (this.isSym("'")) { n++; this.i++; }
        word = n === 1 ? "phẩy" : n === 2 ? "hai phẩy" : "ba phẩy";
      } else if (t.v in CLOSERS) word = this.parens(t.v, prev);
      else if (t.v === "|") word = this.bar();
      else if (t.v === "{") { this.i--; word = this.say(this.group()); }
      else if ("}&~)].".includes(t.v)) word = "";
      else if (t.v in SYMBOLS) word = SYMBOLS[t.v];
      else this.unknown.push(t.v);
      if (word) out.push(word);
      if (!(t.kind === "cmd" && SILENT.has(t.v))) prev = t;
    }
    return tidy(out.join(" "));
  }

  private bar(): string {
    const { low, high } = this.bounds();
    if (low && high) return `, thế cận từ ${this.say(low)} đến ${this.say(high)}`;
    const end = this.tokens.findIndex((t, k) => k >= this.i && t.kind === "sym" && t.v === "|");
    if (end < 0) return "với điều kiện";
    const inner = this.tokens.slice(this.i, end);
    this.i = end + 1;
    return `giá trị tuyệt đối của ${this.say(inner)}${Reader.simple(inner) ? "" : ","}`;
  }

  private command(name: string): string {
    if (SILENT.has(name)) return "";
    switch (name) {
      case "frac": case "dfrac": case "tfrac": {
        const a = this.group(), b = this.group();
        return Reader.simple(a) && Reader.simple(b)
          ? `${this.say(a)} phần ${this.say(b)}`
          : `phân số tử là ${this.say(a)}, mẫu là ${this.say(b)},`;
      }
      case "sqrt": {
        let degree = "hai";
        if (this.isSym("[")) { this.i++; degree = this.say(this.until("]", "[")); }
        const g = this.group();
        return `căn bậc ${degree === "3" ? "ba" : degree} của ${this.say(g)}${Reader.simple(g) ? "" : ","}`;
      }
      case "int": {
        const { low, high } = this.bounds();
        return low && high ? `tích phân từ ${this.say(low)} đến ${this.say(high)} của` : "nguyên hàm của";
      }
      case "lim": {
        const { low } = this.bounds();
        return low ? `giới hạn khi ${this.say(low)} của` : "giới hạn của";
      }
      case "sum": {
        const { low, high } = this.bounds();
        return low && high ? `tổng từ ${this.say(low)} đến ${this.say(high)} của` : "tổng của";
      }
      case "log": {
        const { low } = this.bounds();
        return low ? `lốc cơ số ${this.say(low)} của` : "lốc của";
      }
      case "max": case "min": {
        const { low } = this.bounds();
        return `${WORDS[name]}${low ? ` trên ${this.say(low)}` : ""} của`;
      }
      case "vec": case "overrightarrow": return `vectơ ${this.say(this.group())}`;
      case "overline": case "bar": return `${this.say(this.group())} ngang`;
      case "text": case "mathrm": case "textbf": case "mathbf": case "operatorname": {
        // Chữ trong \text đã mất khoảng trắng khi tách token nên được xử lý trước ở spokenFormula.
        return this.group().map((t) => t.v).join("");
      }
      case "mathbb": return this.say(this.group());
      case "begin": { this.group(); return "hệ gồm:"; }
      case "end": { this.group(); return ""; }
      case "\\": return ", và";
      case "{": return "tập hợp gồm";
      case "}": return "";
      case "|": return "độ dài";
      case "%": return "phần trăm";
    }
    if (name in WORDS) return WORDS[name];
    this.unknown.push(`\\${name}`);
    return "";
  }
}

function tidy(s: string) {
  // "trên đoạn $[1;3]$", "vectơ $\\vec a$": người viết đã nêu tên, công thức nêu lại lần nữa.
  return s.replace(/(^|\s)(nửa khoảng|khoảng|đoạn|vectơ|nguyên hàm|tích phân|giới hạn|tam giác|góc)\s+\2(?=\s)/giu, "$1$2").replace(/\s+/g, " ").replace(/\s+([,.:;?!])/g, "$1").replace(/,(?:\s*,)+/g, ",").replace(/,\s*([.:;?!])/g, "$1").replace(/^[,\s]+|[,\s]+$/g, "");
}

function spokenFormula(latex: string, unknown: string[]): string {
  // Giữ nguyên chữ tiếng Việt trong \text{...}; phần còn lại đọc như công thức.
  return latex.split(/(\\text\s*\{[^{}]*\})/g).map((part) => {
    const text = part.match(/^\\text\s*\{([^{}]*)\}$/);
    if (text && text[1].trim() !== "d") return text[1];
    return new Reader(tokenize(part), unknown).read();
  }).join(" ");
}

export function toSpeech(source: string): Spoken {
  const unknown: string[] = [];
  const text = source
    .split(/(\$\$[\s\S]+?\$\$|\$[^$]+?\$)/g)
    .map((part) => (part.startsWith("$") && part.length > 1 ? ` ${spokenFormula(part.replace(/^\$+|\$+$/g, ""), unknown)} ` : part.replace(/[*_#`]/g, "")))
    .join("");
  return { text: tidy(text), unknown };
}
