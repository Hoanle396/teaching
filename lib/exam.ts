/** Đề tự sinh: đáp án được tính cùng lúc với đề nên luôn khớp, và không chép từ đề hay sách nào. */
const TOPICS_12 = ["Đơn điệu, cực trị", "Lớn nhất, nhỏ nhất", "Tiệm cận", "Nguyên hàm, tích phân", "Ứng dụng tích phân", "Vectơ, tọa độ", "Mặt phẳng, mặt cầu", "Xác suất", "Thống kê"] as const;
const TOPICS_11 = ["Dãy số, cấp số", "Mũ, logarit, lượng giác", "Tổ hợp, đếm"] as const;
const TOPICS_9 = ["Căn thức, rút gọn", "Lập phương trình, hệ phương trình", "Phương trình bậc hai, Viète", "Hình trụ, nón, cầu", "Đường tròn, tỉ số lượng giác", "Tần số, xác suất", "Toán tối ưu"] as const;
export const TOPICS = [...TOPICS_12, ...TOPICS_11, ...TOPICS_9] as const;
export type Topic = (typeof TOPICS)[number];

export type ExamKind = "thpt" | "vao10" | "hsa";
export const EXAMS: Record<ExamKind, { label: string; short: string; grade: 9 | 12; minutes: number; topics: readonly Topic[]; note: string }> = {
  thpt: { label: "Tốt nghiệp THPT", short: "THPT", grade: 12, minutes: 90, topics: TOPICS_12, note: "22 câu, 90 phút: 12 câu chọn đáp án, 4 câu đúng sai, 6 câu trả lời ngắn." },
  vao10: { label: "Vào lớp 10", short: "Vào 10", grade: 9, minutes: 120, topics: TOPICS_9, note: "12 ý theo mạch 5 bài của đề Hà Nội, 120 phút. Đề thật là tự luận, ở đây em chỉ điền kết quả; nhớ trình bày vào vở." },
  hsa: { label: "Đánh giá năng lực HSA, phần Toán", short: "HSA", grade: 12, minutes: 75, topics: [...TOPICS_12, ...TOPICS_11], note: "50 câu, 75 phút: 35 câu chọn đáp án, 15 câu điền đáp án." },
};

/** Mã dạng câu và hạt giống: đủ để dựng lại đúng câu đó, hoặc đổi hạt giống để ra câu tương tự. */
export type Ref = { key: string; seed: number };
type Base = { key: string; seed: number; topic: Topic; statement: string; solution: string };
export type ChoiceQuestion = Base & { part: 1; options: string[]; answer: number };
export type ClaimQuestion = Base & { part: 2; claims: { text: string; truth: boolean }[] };
export type ShortQuestion = Base & { part: 3; answer: number };
export type ExamQuestion = ChoiceQuestion | ClaimQuestion | ShortQuestion;
/** Phần 1: số thứ tự phương án. Phần 2: đúng/sai từng ý. Phần 3: chữ em gõ. */
export type Response = number | (boolean | null)[] | string | undefined;

class Dice {
  private s: number;
  constructor(seed: number) { this.s = seed >>> 0; }
  next() {
    let t = (this.s = (this.s + 0x6d2b79f5) >>> 0);
    t = Math.imul(t ^ (t >>> 15), t | 1);
    t ^= t + Math.imul(t ^ (t >>> 7), t | 61);
    return ((t ^ (t >>> 14)) >>> 0) / 4294967296;
  }
  int(a: number, b: number) { return a + Math.floor(this.next() * (b - a + 1)); }
  pick<T>(list: readonly T[]): T { return list[this.int(0, list.length - 1)]; }
  sign() { return this.next() < 0.5 ? -1 : 1; }
  shuffle<T>(list: T[]): T[] {
    const a = [...list];
    for (let i = a.length - 1; i > 0; i--) { const j = this.int(0, i); [a[i], a[j]] = [a[j], a[i]]; }
    return a;
  }
}

export const vi = (n: number) => String(Math.round(n * 1e6) / 1e6).replace(".", "{,}");
const gcd = (a: number, b: number): number => (b ? gcd(b, a % b) : Math.abs(a));
function frac(a: number, b: number) {
  const g = gcd(a, b) * Math.sign(b);
  const [p, q] = [a / g, b / g];
  return q === 1 ? `${p}` : `${p < 0 ? "-" : ""}\\frac{${Math.abs(p)}}{${q}}`;
}
/** Tổng các số hạng, ví dụ [[1,"x^3"],[-3,"x"],[2,""]] thành x^3 - 3x + 2. */
function terms(list: [number, string][]) {
  const shown = list.filter(([c]) => c !== 0);
  if (!shown.length) return "0";
  return shown.map(([c, v], i) => {
    const size = Math.abs(c) === 1 && v ? v : `${vi(Math.abs(c))}${v}`;
    return i === 0 ? (c < 0 ? `-${size}` : size) : `${c < 0 ? "-" : "+"} ${size}`;
  }).join(" ");
}
const point = (...v: number[]) => `(${v.join("; ")})`;

function choices(d: Dice, right: string, wrong: string[]) {
  const others = [...new Set(wrong)].filter((w) => w !== right).slice(0, 3);
  if (others.length < 3) throw new Error(`Thiếu phương án nhiễu cho ${right}`);
  const options = d.shuffle([right, ...others]);
  return { options: options.map((o) => `$${o}$`), answer: options.indexOf(right) };
}
const near = (n: number) => [n + 1, n - 1, n + 2, n - 2, n + 3].map(String);
/** Mỗi ý có một bản đúng và một bản sai; rút ngẫu nhiên. */
const claims = (d: Dice, list: [string, string][]) => list.map(([right, wrong]) => { const truth = d.next() < 0.5; return { text: truth ? right : wrong, truth }; });

function comb(n: number, k: number) { let v = 1; for (let i = 0; i < k; i++) v = (v * (n - i)) / (i + 1); return Math.round(v); }

type Maker<Q extends ExamQuestion> = { key: string; topic: Topic; make: (d: Dice) => Omit<Q, "key" | "seed" | "topic" | "part"> };

const PART1: Maker<ChoiceQuestion>[] = [
  { key: "don-dieu", topic: "Đơn điệu, cực trị", make(d) {
    const k = d.int(1, 4), c = d.int(-5, 5);
    return { statement: `Hàm số $y = ${terms([[1, "x^3"], [-3 * k, "x^2"], [c, ""]])}$ nghịch biến trên khoảng nào dưới đây?`, ...choices(d, `(0; ${2 * k})`, ["(-\\infty; 0)", `(${2 * k}; +\\infty)`, `(${-2 * k}; 0)`]),
      solution: `$y' = 3x^2 - ${6 * k}x = 3x(x - ${2 * k})$. $y' < 0$ khi $0 < x < ${2 * k}$ nên hàm số nghịch biến trên $(0; ${2 * k})$.` };
  } },
  { key: "cuc-dai", topic: "Đơn điệu, cực trị", make(d) {
    const a = d.pick([2, 3, 4]), c = d.int(-4, 5);
    return { statement: `Giá trị cực đại của hàm số $y = ${terms([[-1, "x^4"], [2 * a, "x^2"], [c, ""]])}$ bằng`, ...choices(d, `${a * a + c}`, [`${c}`, `${a + c}`, `${c - a * a}`]),
      solution: `$y' = -4x^3 + ${4 * a}x = 0$ khi $x = 0$ hoặc $x^2 = ${a}$. Hàm số đạt cực đại tại $x^2 = ${a}$, giá trị là $${-a * a} + ${2 * a * a}${c ? ` ${c < 0 ? "-" : "+"} ${Math.abs(c)}` : ""} = ${a * a + c}$.` };
  } },
  { key: "gtln", topic: "Lớn nhất, nhỏ nhất", make(d) {
    const k = d.int(1, 3), c = d.int(-4, 6), m = 2 * k ** 3;
    return { statement: `Giá trị lớn nhất của hàm số $f(x) = ${terms([[1, "x^3"], [-3 * k * k, "x"], [c, ""]])}$ trên đoạn $[0; ${2 * k}]$ bằng`, ...choices(d, `${c + m}`, [`${c}`, `${c - m}`, `${c + 2 * m}`]),
      solution: `$f'(x) = 3x^2 - ${3 * k * k} = 0$ tại $x = ${k}$. So sánh $f(0) = ${c}$, $f(${k}) = ${c - m}$, $f(${2 * k}) = ${c + m}$. Giá trị lớn nhất là $${c + m}$.` };
  } },
  { key: "tiem-can", topic: "Tiệm cận", make(d) {
    const a = d.int(2, 6), e = d.int(1, 5), b = -d.int(1, 7);
    return { statement: `Tiệm cận ngang của đồ thị hàm số $y = \\frac{${terms([[a, "x"], [b, ""]])}}{x + ${e}}$ là đường thẳng`, ...choices(d, `y = ${a}`, [`x = ${-e}`, `y = ${-e}`, `x = ${a}`]),
      solution: `Khi $x \\to \\pm\\infty$ thì $y \\to ${a}$, nên tiệm cận ngang là $y = ${a}$. Còn $x = ${-e}$ là tiệm cận đứng.` };
  } },
  { key: "nguyen-ham", topic: "Nguyên hàm, tích phân", make(d) {
    const a = d.int(2, 6);
    return { statement: `Họ nguyên hàm của hàm số $f(x) = ${2 * a}x + \\cos x$ là`, ...choices(d, `${a}x^2 + \\sin x + C`, [`${a}x^2 - \\sin x + C`, `${2 * a}x^2 + \\sin x + C`, `${2 * a} - \\sin x + C`]),
      solution: `Nguyên hàm của $${2 * a}x$ là $${a}x^2$, của $\\cos x$ là $\\sin x$. Vậy họ nguyên hàm là $${a}x^2 + \\sin x + C$.` };
  } },
  { key: "tich-phan", topic: "Nguyên hàm, tích phân", make(d) {
    const p = d.int(2, 7), q = d.pick([1, 2, 3, 4, 5].filter((n) => n !== p)), k = d.int(2, 4), a = d.int(0, 2), b = a + d.int(1, 4);
    const I = (f: string) => `\\int_${a}^${b} ${f}\\,dx`;
    return { statement: `Biết $${I("f(x)")} = ${p}$ và $${I("g(x)")} = ${q}$. Khi đó $${I(`[${k}f(x) - g(x)]`)}$ bằng`, ...choices(d, `${k * p - q}`, [`${k * p + q}`, `${p - q}`, `${k * (p - q)}`, ...near(k * p - q)]),
      solution: `Tách tích phân: $${k} \\cdot ${p} - ${q} = ${k * p - q}$.` };
  } },
  { key: "dien-tich", topic: "Ứng dụng tích phân", make(d) {
    const k = d.pick([2, 4, 5, 6]);
    return { statement: `Diện tích hình phẳng giới hạn bởi hai đường $y = x^2$ và $y = ${k}x$ bằng`, ...choices(d, frac(k ** 3, 6), [frac(k ** 3, 3), frac(k * k, 2), frac(k ** 3, 2)]),
      solution: `Hai đường cắt nhau tại $x = 0$ và $x = ${k}$. Diện tích là $\\int_0^${k} (${k}x - x^2)\\,dx = ${frac(k ** 3, 6)}$.` };
  } },
  { key: "vo-huong", topic: "Vectơ, tọa độ", make(d) {
    const u = [d.int(1, 4), -d.int(1, 3), d.int(1, 3)], v = [d.int(1, 3), d.int(1, 4), -d.int(1, 3)];
    const p = u.map((n, i) => n * v[i]), s = p[0] + p[1] + p[2];
    return { statement: `Trong không gian $Oxyz$, cho $\\vec{u} = ${point(...u)}$ và $\\vec{v} = ${point(...v)}$. Tích vô hướng $\\vec{u} \\cdot \\vec{v}$ bằng`, ...choices(d, `${s}`, [`${p[0] - p[1] + p[2]}`, `${-s}`, `${p[0] + p[1] - p[2]}`, ...near(s)]),
      solution: `Nhân từng cặp tọa độ rồi cộng: $${p[0]} + (${p[1]}) + (${p[2]}) = ${s}$.` };
  } },
  { key: "phap-tuyen", topic: "Mặt phẳng, mặt cầu", make(d) {
    const a = d.int(2, 3), b = -d.int(4, 5), c = d.pick([1, 6, 7]), e = d.pick([-8, 8, 9]);
    return { statement: `Trong không gian $Oxyz$, một vectơ pháp tuyến của mặt phẳng $${terms([[a, "x"], [b, "y"], [c, "z"], [e, ""]])} = 0$ là`, ...choices(d, point(a, b, c), [point(a, b, e), point(a, -b, c), point(b, c, e)]),
      solution: `Vectơ pháp tuyến lấy từ hệ số của $x$, $y$, $z$: $${point(a, b, c)}$.` };
  } },
  { key: "mat-cau", topic: "Mặt phẳng, mặt cầu", make(d) {
    const [a, b, c, r] = [d.int(1, 5), d.int(1, 5), d.int(1, 5), d.int(2, 6)];
    return { statement: `Trong không gian $Oxyz$, mặt cầu $(x - ${a})^2 + (y + ${b})^2 + (z - ${c})^2 = ${r * r}$ có tâm $I$ và bán kính $R$ là`, ...choices(d, `I${point(a, -b, c)},\\ R = ${r}`, [`I${point(-a, b, -c)},\\ R = ${r}`, `I${point(a, -b, c)},\\ R = ${r * r}`, `I${point(-a, b, -c)},\\ R = ${r * r}`]),
      solution: `Đọc ngược dấu trong ngoặc: tâm $I${point(a, -b, c)}$. Bán kính $R = \\sqrt{${r * r}} = ${r}$.` };
  } },
  { key: "co-dieu-kien", topic: "Xác suất", make(d) {
    const b = d.pick([0.4, 0.5, 0.8]), cond = d.pick([0.25, 0.75]), ab = b * cond;
    return { statement: `Cho hai biến cố $A$, $B$ có $P(B) = ${vi(b)}$ và $P(A \\cap B) = ${vi(ab)}$. Khi đó $P(A|B)$ bằng`, ...choices(d, vi(cond), [vi(ab * b), vi(b - ab), vi(1 - cond), vi(b + ab)]),
      solution: `$P(A|B) = \\frac{P(A \\cap B)}{P(B)} = \\frac{${vi(ab)}}{${vi(b)}} = ${vi(cond)}$.` };
  } },
  { key: "khoang-bien-thien", topic: "Thống kê", make(d) {
    const a = d.int(2, 8) * 5, w = d.pick([5, 10]), n = d.int(4, 6);
    const groups = Array.from({ length: n }, (_, i) => `[${a + i * w}; ${a + (i + 1) * w})`);
    return { statement: `Một mẫu số liệu ghép nhóm gồm các nhóm $${groups.join("$, $")}$, nhóm nào cũng có số liệu. Khoảng biến thiên của mẫu số liệu này bằng`, ...choices(d, `${n * w}`, [`${(n - 1) * w}`, `${w}`, `${a + n * w}`, `${(n + 1) * w}`]),
      solution: `Lấy đầu mút phải của nhóm cuối trừ đầu mút trái của nhóm đầu: $${a + n * w} - ${a} = ${n * w}$.` };
  } },
];

const PART1_11: Maker<ChoiceQuestion>[] = [
  { key: "cap-so-cong", topic: "Dãy số, cấp số", make(d) {
    const u = d.int(-5, 6), k = d.pick([2, 3, 4, 5]), n = d.int(8, 15), v = u + (n - 1) * k;
    return { statement: `Cho cấp số cộng $(u_n)$ có $u_1 = ${u}$ và công sai $d = ${k}$. Số hạng $u_{${n}}$ bằng`, ...choices(d, `${v}`, [`${v + k}`, `${v - k}`, `${u * k + n}`, ...near(v)]),
      solution: `$u_{${n}} = u_1 + ${n - 1}d = ${u} + ${n - 1} \\cdot ${k} = ${v}$.` };
  } },
  { key: "cap-so-nhan", topic: "Dãy số, cấp số", make(d) {
    const u = d.int(1, 5), q = d.pick([2, 3]), n = d.int(4, 6), v = u * q ** (n - 1);
    return { statement: `Cho cấp số nhân $(u_n)$ có $u_1 = ${u}$ và công bội $q = ${q}$. Số hạng $u_{${n}}$ bằng`, ...choices(d, `${v}`, [`${v * q}`, `${v / q}`, `${u + (n - 1) * q}`, ...near(v)]),
      solution: `$u_{${n}} = u_1 \\cdot q^{${n - 1}} = ${u} \\cdot ${q ** (n - 1)} = ${v}$.` };
  } },
  { key: "logarit", topic: "Mũ, logarit, lượng giác", make(d) {
    const t = d.int(2, 5), m = d.int(1, 4), n = d.pick([2, 3]), v = m + n * t;
    return { statement: `Cho $a > 0$, $a \\ne 1$, $b > 0$ và $\\log_a b = ${t}$. Giá trị của $\\log_a (${m === 1 ? "a" : `a^${m}`} b^${n})$ bằng`, ...choices(d, `${v}`, [`${m * n * t}`, `${m + t}`, `${m * t + n}`, ...near(v)]),
      solution: `Tách logarit của tích: $${m} + ${n}\\log_a b = ${m} + ${n} \\cdot ${t} = ${v}$.` };
  } },
  { key: "phuong-trinh-mu", topic: "Mũ, logarit, lượng giác", make(d) {
    const a = d.pick([2, 3, 5]), n = d.int(2, 4), c = d.pick([-3, -2, -1, 1, 2, 3]), v = n - c;
    return { statement: `Nghiệm của phương trình $${a}^{x ${c < 0 ? "-" : "+"} ${Math.abs(c)}} = ${a ** n}$ là`, ...choices(d, `x = ${v}`, [n + c, n, v + 1, v - 1, v + 2].map((x) => `x = ${x}`)),
      solution: `Viết $${a ** n} = ${a}^${n}$ nên $x ${c < 0 ? "-" : "+"} ${Math.abs(c)} = ${n}$, tức $x = ${v}$.` };
  } },
  { key: "sin-lon-nhat", topic: "Mũ, logarit, lượng giác", make(d) {
    const a = d.int(2, 6), b = d.pick([-4, -3, -1, 1, 2, 5]);
    return { statement: `Giá trị lớn nhất của hàm số $y = ${a}\\sin x ${b < 0 ? "-" : "+"} ${Math.abs(b)}$ bằng`, ...choices(d, `${a + b}`, [`${b - a}`, `${a}`, `${b}`, ...near(a + b)]),
      solution: `Vì $-1 \\le \\sin x \\le 1$ nên $y \\le ${a} ${b < 0 ? "-" : "+"} ${Math.abs(b)} = ${a + b}$.` };
  } },
  { key: "chon-nhom", topic: "Tổ hợp, đếm", make(d) {
    const n = d.int(7, 12), m = d.pick([2, 3]), v = comb(n, m);
    return { statement: `Số cách chọn $${m}$ học sinh từ một nhóm $${n}$ học sinh là`, ...choices(d, `${v}`, [`${v * (m === 2 ? 2 : 6)}`, `${n * m}`, `${n ** m}`, ...near(v)]),
      solution: `Chọn không kể thứ tự nên dùng tổ hợp chập $${m}$ của $${n}$: $${v}$ cách.` };
  } },
];

const PART2: Maker<ClaimQuestion>[] = [
  { key: "khao-sat", topic: "Đơn điệu, cực trị", make(d) {
    const k = d.int(1, 3), c = d.int(-3, 4), m = 2 * k ** 3;
    return { statement: `Cho hàm số $y = f(x) = ${terms([[1, "x^3"], [-3 * k * k, "x"], [c, ""]])}$.`, claims: claims(d, [
      [`Đạo hàm của hàm số là $f'(x) = 3x^2 - ${3 * k * k}$.`, `Đạo hàm của hàm số là $f'(x) = 3x^2 + ${3 * k * k}$.`],
      [`Hàm số nghịch biến trên khoảng $(${-k}; ${k})$.`, `Hàm số đồng biến trên khoảng $(${-k}; ${k})$.`],
      [`Giá trị cực đại của hàm số bằng $${c + m}$.`, `Giá trị cực đại của hàm số bằng $${c - m}$.`],
      [`Trên đoạn $[0; ${2 * k}]$, giá trị nhỏ nhất của hàm số bằng $${c - m}$.`, `Trên đoạn $[0; ${2 * k}]$, giá trị nhỏ nhất của hàm số bằng $${c}$.`]]),
      solution: `$f'(x) = 3x^2 - ${3 * k * k}$ bằng 0 tại $x = \\pm ${k}$, âm giữa hai nghiệm. Cực đại $f(${-k}) = ${c + m}$, cực tiểu $f(${k}) = ${c - m}$. Trên $[0; ${2 * k}]$: $f(0) = ${c}$, $f(${k}) = ${c - m}$, $f(${2 * k}) = ${c + m}$.` };
  } },
  { key: "chuyen-dong", topic: "Ứng dụng tích phân", make(d) {
    const a = d.int(1, 3), b = d.int(2, 8), T = d.int(3, 6), s = a * T * T + b * T;
    return { statement: `Một xe chạy với vận tốc $v(t) = ${2 * a}t + ${b}$ (m/s), $t$ tính bằng giây kể từ lúc bắt đầu quan sát.`, claims: claims(d, [
      [`Vận tốc của xe lúc $t = ${T}$ là $${2 * a * T + b}$ m/s.`, `Vận tốc của xe lúc $t = ${T}$ là $${a * T + b}$ m/s.`],
      [`Gia tốc của xe không đổi và bằng $${2 * a}$ m/s².`, `Gia tốc của xe không đổi và bằng $${b}$ m/s².`],
      [`Quãng đường xe đi trong $${T}$ giây đầu là $\\int_0^${T} v(t)\\,dt$.`, `Quãng đường xe đi trong $${T}$ giây đầu là $v(${T}) - v(0)$.`],
      [`Quãng đường xe đi trong $${T}$ giây đầu bằng $${s}$ m.`, `Quãng đường xe đi trong $${T}$ giây đầu bằng $${s + a * T * T}$ m.`]]),
      solution: `Quãng đường là tích phân của vận tốc: $\\int_0^${T} (${2 * a}t + ${b})\\,dt = ${a * T * T} + ${b * T} = ${s}$ m. Gia tốc là đạo hàm của vận tốc: $${2 * a}$ m/s². $v(${T}) = ${2 * a * T + b}$ m/s.` };
  } },
  { key: "trung-truc", topic: "Mặt phẳng, mặt cầu", make(d) {
    const A = [d.int(-3, 3), d.int(-3, 3), d.int(-3, 3)], u = [2 * d.int(1, 2), 2 * d.sign(), 2 * d.int(1, 2)];
    const B = A.map((n, i) => n + u[i]), M = A.map((n, i) => n + u[i] / 2), sq = u.reduce((s, n) => s + n * n, 0);
    const h = u.map((n) => n / 2), k = h.reduce((s, n, i) => s + n * M[i], 0);
    const plane = (e: number) => `${terms([[h[0], "x"], [h[1], "y"], [h[2], "z"], [-e, ""]])} = 0`;
    return { statement: `Trong không gian $Oxyz$, cho hai điểm $A${point(...A)}$ và $B${point(...B)}$.`, claims: claims(d, [
      [`$\\vec{AB} = ${point(...u)}$.`, `$\\vec{AB} = ${point(...u.map((n) => -n))}$.`],
      [`Trung điểm của đoạn thẳng $AB$ là $M${point(...M)}$.`, `Trung điểm của đoạn thẳng $AB$ là $M${point(...h)}$${h.every((n, i) => n === M[i]) ? " và $M$ trùng $A$" : ""}.`],
      [`$AB^2 = ${sq}$.`, `$AB^2 = ${sq + 4}$.`],
      [`Mặt phẳng trung trực của đoạn thẳng $AB$ có phương trình $${plane(k)}$.`, `Mặt phẳng trung trực của đoạn thẳng $AB$ có phương trình $${plane(k + 1)}$.`]]),
      solution: `$\\vec{AB} = ${point(...u)}$, $AB^2 = ${sq}$, trung điểm $M${point(...M)}$. Mặt phẳng trung trực qua $M$ và nhận $${point(...h)}$ làm vectơ pháp tuyến: $${plane(k)}$.` };
  } },
  { key: "hai-may", topic: "Xác suất", make(d) {
    const [s, p, q] = d.pick([[0.6, 0.02, 0.03], [0.4, 0.03, 0.02], [0.5, 0.01, 0.03], [0.5, 0.03, 0.01]]);
    const t = s * p + (1 - s) * q, back = (s * p) / t, pc = (n: number) => `${vi(n * 100)}\\%`;
    return { statement: `Một xưởng có hai máy. Máy I làm ra $${pc(s)}$ số sản phẩm, còn lại do máy II. Tỉ lệ phế phẩm của máy I là $${pc(p)}$, của máy II là $${pc(q)}$. Lấy ngẫu nhiên một sản phẩm của xưởng.`, claims: claims(d, [
      [`Xác suất sản phẩm do máy II làm ra bằng $${vi(1 - s)}$.`, `Xác suất sản phẩm do máy II làm ra bằng $${vi(q)}$.`],
      [`Biết sản phẩm do máy I làm ra, xác suất nó là phế phẩm bằng $${vi(p)}$.`, `Biết sản phẩm do máy I làm ra, xác suất nó là phế phẩm bằng $${vi(s * p)}$.`],
      [`Xác suất sản phẩm là phế phẩm bằng $${vi(t)}$.`, `Xác suất sản phẩm là phế phẩm bằng $${vi(p + q)}$.`],
      [`Biết sản phẩm là phế phẩm, xác suất nó do máy I làm ra bằng $${vi(back)}$.`, `Biết sản phẩm là phế phẩm, xác suất nó do máy I làm ra bằng $${vi(back + 0.1)}$.`]]),
      solution: `Xác suất toàn phần: $${vi(s)} \\cdot ${vi(p)} + ${vi(1 - s)} \\cdot ${vi(q)} = ${vi(t)}$. Công thức Bayes: $\\frac{${vi(s * p)}}{${vi(t)}} = ${vi(back)}$.` };
  } },
];

const PART3: Maker<ShortQuestion>[] = [
  { key: "cai-hop", topic: "Lớn nhất, nhỏ nhất", make(d) {
    const k = d.int(1, 5);
    return { statement: `Từ một tấm bìa hình vuông cạnh $${6 * k}$ cm, người ta cắt ở bốn góc bốn hình vuông bằng nhau rồi gập lại thành một chiếc hộp không nắp. Thể tích lớn nhất của chiếc hộp là bao nhiêu xăng-ti-mét khối?`, answer: 16 * k ** 3,
      solution: `Gọi cạnh hình vuông bị cắt là $x$, $0 < x < ${3 * k}$. $V(x) = x(${6 * k} - 2x)^2$, $V'(x) = (${6 * k} - 2x)(${6 * k} - 6x) = 0$ tại $x = ${k}$. $V(${k}) = ${k} \\cdot ${4 * k}^2 = ${16 * k ** 3}$.` };
  } },
  { key: "khoang-cach", topic: "Mặt phẳng, mặt cầu", make(d) {
    const A = [d.int(-3, 4), d.int(-3, 4), d.int(-3, 4)], t = d.int(1, 6), s = 2 * A[0] - 2 * A[1] + A[2], e = 3 * t - s;
    return { statement: `Trong không gian $Oxyz$, tính khoảng cách từ điểm $A${point(...A)}$ đến mặt phẳng $${terms([[2, "x"], [-2, "y"], [1, "z"], [e, ""]])} = 0$.`, answer: t,
      solution: `Thay tọa độ $A$ vào vế trái được $${3 * t}$. Độ dài vectơ pháp tuyến $\\sqrt{4 + 4 + 1} = 3$. Khoảng cách là $\\frac{${3 * t}}{3} = ${t}$.` };
  } },
  { key: "cong-parabol", topic: "Ứng dụng tích phân", make(d) {
    const w = d.pick([3, 6, 9, 12]), h = d.int(3, 8);
    return { statement: `Một chiếc cổng có dạng parabol, chân cổng rộng $${w}$ m và đỉnh cổng cao $${h}$ m so với mặt đất. Diện tích mặt cổng là bao nhiêu mét vuông?`, answer: (2 * w * h) / 3,
      solution: `Đặt gốc tọa độ ở giữa chân cổng: $y = ${h}\\left(1 - \\frac{4x^2}{${w * w}}\\right)$. Lấy tích phân từ $-\\frac{${w}}{2}$ đến $\\frac{${w}}{2}$ được $\\frac{2}{3} \\cdot ${w} \\cdot ${h} = ${vi((2 * w * h) / 3)}$.` };
  } },
  { key: "phanh-xe", topic: "Ứng dụng tích phân", make(d) {
    const v = d.pick([10, 15, 20, 25]), T = v / 5;
    return { statement: `Một ô tô đang chạy với vận tốc $${v}$ m/s thì người lái đạp phanh, từ đó xe chuyển động chậm dần đều với vận tốc $v(t) = ${v} - 5t$ (m/s). Từ lúc đạp phanh đến khi dừng hẳn, xe đi thêm bao nhiêu mét?`, answer: (v * v) / 10,
      solution: `Xe dừng khi $${v} - 5t = 0$, tức $t = ${T}$. Quãng đường: $\\int_0^${T} (${v} - 5t)\\,dt = ${vi((v * v) / 10)}$ m.` };
  } },
  { key: "phuong-sai", topic: "Thống kê", make(d) {
    const [n, m] = d.pick([[1, 2], [2, 4], [1, 6], [3, 2], [6, 4], [5, 6]]), a = 2 * d.int(0, 5);
    return { statement: `Thời gian tự học trong tuần (giờ) của một nhóm học sinh: nhóm $[${a}; ${a + 2})$ có $${n}$ em, nhóm $[${a + 2}; ${a + 4})$ có $${m}$ em, nhóm $[${a + 4}; ${a + 6})$ có $${n}$ em. Tính phương sai của mẫu số liệu ghép nhóm này.`, answer: (8 * n) / (2 * n + m),
      solution: `Giá trị đại diện: $${a + 1}$, $${a + 3}$, $${a + 5}$. Trung bình là $${a + 3}$. Phương sai: $\\frac{${n} \\cdot 2^2 + ${m} \\cdot 0 + ${n} \\cdot 2^2}{${2 * n + m}} = ${vi((8 * n) / (2 * n + m))}$.` };
  } },
  { key: "toan-phan", topic: "Xác suất", make(d) {
    const r = d.pick([0.2, 0.3, 0.4]), p = d.pick([0.5, 0.6, 0.7]), q = d.pick([0.1, 0.2]), ans = r * p + (1 - r) * q;
    return { statement: `Xác suất trời mưa vào một buổi sáng là $${vi(r)}$. Nếu trời mưa, xác suất An đi học muộn là $${vi(p)}$; nếu không mưa, xác suất đó là $${vi(q)}$. Tính xác suất An đi học muộn vào một buổi sáng.`, answer: Math.round(ans * 1e6) / 1e6,
      solution: `Xác suất toàn phần: $${vi(r)} \\cdot ${vi(p)} + ${vi(1 - r)} \\cdot ${vi(q)} = ${vi(ans)}$.` };
  } },
];

const PART3_11: Maker<ShortQuestion>[] = [
  { key: "tong-cap-so-cong", topic: "Dãy số, cấp số", make(d) {
    const a = d.int(10, 20), k = d.int(2, 4), n = d.pick([10, 12, 15, 20]), s = (n * (2 * a + (n - 1) * k)) / 2;
    return { statement: `Một rạp hát có $${n}$ hàng ghế. Hàng đầu có $${a}$ ghế, mỗi hàng sau nhiều hơn hàng ngay trước $${k}$ ghế. Rạp có tất cả bao nhiêu ghế?`, answer: s,
      solution: `Số ghế các hàng là cấp số cộng $u_1 = ${a}$, $d = ${k}$. Tổng $S = \\frac{${n}(2 \\cdot ${a} + ${n - 1} \\cdot ${k})}{2} = ${s}$.` };
  } },
  { key: "lai-kep", topic: "Mũ, logarit, lượng giác", make(d) {
    const p = d.pick([100, 200, 300, 500]), r = d.pick([5, 10]), v = Math.round(p * (1 + r / 100) ** 2 * 100) / 100;
    return { statement: `Gửi $${p}$ triệu đồng vào ngân hàng với lãi suất $${r}\\%$ một năm, lãi nhập gốc sau mỗi năm. Sau $2$ năm được bao nhiêu triệu đồng cả gốc lẫn lãi?`, answer: v,
      solution: `$${p} \\cdot (1 + ${vi(r / 100)})^2 = ${vi(v)}$ triệu đồng.` };
  } },
  { key: "chon-nam-nu", topic: "Tổ hợp, đếm", make(d) {
    const a = d.int(4, 7), b = d.int(3, 6), v = comb(a, 2) * b;
    return { statement: `Một tổ có $${a}$ nam và $${b}$ nữ. Có bao nhiêu cách chọn $3$ bạn gồm đúng $2$ nam và $1$ nữ?`, answer: v,
      solution: `Chọn $2$ nam: $${comb(a, 2)}$ cách. Chọn $1$ nữ: $${b}$ cách. Nhân lại: $${v}$ cách.` };
  } },
];

const TRIPLES = [[3, 4, 5], [6, 8, 10], [5, 12, 13], [8, 15, 17], [9, 12, 15]] as const;
const PART3_9: Maker<ShortQuestion>[] = [
  { key: "9-the-so", topic: "Tần số, xác suất", make(d) {
    const [n, k] = d.pick([[20, 4], [20, 5], [40, 8], [50, 5], [40, 5], [20, 10]]), c = n / k;
    return { statement: `Một hộp có $${n}$ thẻ cùng loại, đánh số từ $1$ đến $${n}$. Lấy ngẫu nhiên một thẻ. Tính xác suất để số trên thẻ chia hết cho $${k}$.`, answer: c / n,
      solution: `Từ $1$ đến $${n}$ có $${c}$ số chia hết cho $${k}$. Xác suất là $\\frac{${c}}{${n}} = ${vi(c / n)}$.` };
  } },
  { key: "9-tan-so", topic: "Tần số, xác suất", make(d) {
    const n = d.pick([40, 50, 80, 200]), p = d.pick([10, 20, 30, 40, 60]), m = (n * p) / 100;
    return { statement: `Khảo sát $${n}$ học sinh về môn thể thao yêu thích, có $${m}$ em chọn bơi lội. Tần số tương đối của lựa chọn bơi lội là bao nhiêu phần trăm?`, answer: p,
      solution: `$\\frac{${m}}{${n}} \\cdot 100\\% = ${p}\\%$.` };
  } },
  { key: "9-gia-tri", topic: "Căn thức, rút gọn", make(d) {
    const b = d.int(1, 3), t = d.pick([1, 2, 4]), k = b + t, a = d.int(1, 6), v = (k + a) / t;
    return { statement: `Tính giá trị của biểu thức $A = \\frac{\\sqrt{x} + ${a}}{\\sqrt{x} - ${b}}$ khi $x = ${k * k}$.`, answer: v,
      solution: `$x = ${k * k}$ thỏa mãn điều kiện và $\\sqrt{x} = ${k}$. $A = \\frac{${k + a}}{${t}} = ${vi(v)}$.` };
  } },
  { key: "9-rut-gon", topic: "Căn thức, rút gọn", make(d) {
    const [p, q, t] = [d.int(3, 7), d.int(2, 5), d.int(2, 4)], n = d.pick([2, 3, 5]), v = p + q - t;
    return { statement: `Rút gọn $\\sqrt{${n * p * p}} + \\sqrt{${n * q * q}} - \\sqrt{${n * t * t}}$ được kết quả dạng $m\\sqrt{${n}}$. Tìm $m$.`, answer: v,
      solution: `Đưa thừa số ra ngoài căn: $${p}\\sqrt{${n}} + ${q}\\sqrt{${n}} - ${t}\\sqrt{${n}} = ${v}\\sqrt{${n}}$.` };
  } },
  { key: "9-mua-hang", topic: "Lập phương trình, hệ phương trình", make(d) {
    const x = d.int(6, 15), y = d.int(3, 5), [a, b, m, n] = d.pick([[5, 3, 2, 4], [4, 5, 3, 2], [3, 2, 5, 6]]);
    return { statement: `Lan mua $${a}$ quyển vở và $${b}$ cây bút hết $${a * x + b * y}$ nghìn đồng. Minh mua $${m}$ quyển vở và $${n}$ cây bút cùng loại hết $${m * x + n * y}$ nghìn đồng. Mỗi quyển vở giá bao nhiêu nghìn đồng?`, answer: x,
      solution: `Gọi giá vở là $x$, giá bút là $y$ (nghìn đồng). Hệ: $${a}x + ${b}y = ${a * x + b * y}$ và $${m}x + ${n}y = ${m * x + n * y}$. Giải được $x = ${x}$, $y = ${y}$.` };
  } },
  { key: "9-chuyen-dong", topic: "Lập phương trình, hệ phương trình", make(d) {
    const [s, v] = d.pick([[120, 30], [200, 40], [300, 50], [420, 60]]);
    return { statement: `Một ô tô đi quãng đường $${s}$ km với vận tốc không đổi. Nếu mỗi giờ đi nhanh hơn $10$ km thì đến sớm hơn $1$ giờ. Tính vận tốc ban đầu của ô tô (km/h).`, answer: v,
      solution: `Gọi vận tốc là $x$, $x > 0$. $\\frac{${s}}{x} - \\frac{${s}}{x + 10} = 1$, thu được $x^2 + 10x - ${10 * s} = 0$. Nhận nghiệm dương $x = ${v}$.` };
  } },
  { key: "9-vuot-muc", topic: "Lập phương trình, hệ phương trình", make(d) {
    const x = d.int(3, 7) * 100, y = d.int(2, 6) * 100, [p, q] = d.pick([[10, 20], [15, 10], [20, 15]]), e = (x * p + y * q) / 100;
    return { statement: `Theo kế hoạch hai tổ làm $${x + y}$ sản phẩm. Thực tế tổ I vượt mức $${p}\\%$, tổ II vượt mức $${q}\\%$ nên cả hai làm được $${x + y + e}$ sản phẩm. Theo kế hoạch tổ I phải làm bao nhiêu sản phẩm?`, answer: x,
      solution: `Gọi kế hoạch hai tổ là $x$, $y$. $x + y = ${x + y}$ và $${vi(p / 100)}x + ${vi(q / 100)}y = ${e}$. Giải được $x = ${x}$, $y = ${y}$.` };
  } },
  { key: "9-viete", topic: "Phương trình bậc hai, Viète", make(d) {
    const a = d.int(1, 6), b = d.pick([-5, -4, -3, -2, 7, 8]), S = a + b, P = a * b;
    return { statement: `Gọi $x_1$, $x_2$ là hai nghiệm của phương trình $${terms([[1, "x^2"], [-S, "x"], [P, ""]])} = 0$. Tính $x_1^2 + x_2^2$.`, answer: a * a + b * b,
      solution: `Theo định lí Viète: $x_1 + x_2 = ${S}$, $x_1x_2 = ${P}$. $x_1^2 + x_2^2 = (x_1 + x_2)^2 - 2x_1x_2 = ${S * S} ${P > 0 ? "-" : "+"} ${Math.abs(2 * P)} = ${a * a + b * b}$.` };
  } },
  { key: "9-tham-so", topic: "Phương trình bậc hai, Viète", make(d) {
    const a = d.int(1, 3), m = d.int(-5, a * a - 1), K = 4 * a * a - 2 * m;
    return { statement: `Tìm $m$ để phương trình $x^2 - ${2 * a}x + m = 0$ có hai nghiệm $x_1$, $x_2$ thỏa mãn $x_1^2 + x_2^2 = ${K}$.`, answer: m,
      solution: `Có nghiệm khi $\\Delta' = ${a * a} - m \\ge 0$. $x_1^2 + x_2^2 = ${4 * a * a} - 2m = ${K}$ nên $m = ${m}$, thỏa mãn điều kiện.` };
  } },
  { key: "9-parabol", topic: "Phương trình bậc hai, Viète", make(d) {
    const a = d.int(-4, -1), b = d.pick([1, 2, 3, 4, 5].filter((n) => n !== -a));
    return { statement: `Đường thẳng $y = ${terms([[a + b, "x"], [-a * b, ""]])}$ cắt parabol $y = x^2$ tại hai điểm phân biệt. Tìm hoành độ lớn hơn trong hai giao điểm.`, answer: b,
      solution: `Phương trình hoành độ giao điểm: $${terms([[1, "x^2"], [-(a + b), "x"], [a * b, ""]])} = 0$, có nghiệm $${a}$ và $${b}$. Hoành độ lớn hơn là $${b}$.` };
  } },
  { key: "9-hinh-tru", topic: "Hình trụ, nón, cầu", make(d) {
    const r = d.int(2, 6), h = d.int(5, 12);
    return { statement: `Một hộp sữa hình trụ có bán kính đáy $${r}$ cm và chiều cao $${h}$ cm. Thể tích hộp bằng $k\\pi$ xăng-ti-mét khối. Tìm $k$.`, answer: r * r * h,
      solution: `$V = \\pi r^2 h = \\pi \\cdot ${r * r} \\cdot ${h} = ${r * r * h}\\pi$.` };
  } },
  { key: "9-hinh-non", topic: "Hình trụ, nón, cầu", make(d) {
    const [r, h, l] = d.pick(TRIPLES);
    return { statement: `Một chiếc nón có bán kính đáy $${r}$ dm và chiều cao $${h}$ dm. Diện tích xung quanh của nón bằng $k\\pi$ đề-xi-mét vuông. Tìm $k$.`, answer: r * l,
      solution: `Đường sinh $l = \\sqrt{${r * r} + ${h * h}} = ${l}$ dm. $S = \\pi r l = ${r * l}\\pi$.` };
  } },
  { key: "9-tiep-tuyen", topic: "Đường tròn, tỉ số lượng giác", make(d) {
    const [r, t, o] = d.pick(TRIPLES);
    return { statement: `Từ điểm $A$ cách tâm $O$ của đường tròn bán kính $${r}$ cm một khoảng $${o}$ cm, kẻ tiếp tuyến $AB$ với $B$ là tiếp điểm. Tính độ dài $AB$ (cm).`, answer: t,
      solution: `$AB \\perp OB$ nên $AB = \\sqrt{OA^2 - OB^2} = \\sqrt{${o * o} - ${r * r}} = ${t}$ cm.` };
  } },
  { key: "9-goc-noi-tiep", topic: "Đường tròn, tỉ số lượng giác", make(d) {
    const a = d.int(4, 16) * 10;
    return { statement: `Cho đường tròn tâm $O$ và hai điểm $A$, $B$ trên đường tròn sao cho góc ở tâm $AOB$ bằng $${a}$ độ. Điểm $C$ nằm trên cung lớn $AB$. Góc $ACB$ bằng bao nhiêu độ?`, answer: a / 2,
      solution: `Góc nội tiếp bằng nửa góc ở tâm cùng chắn cung nhỏ $AB$: $${a} : 2 = ${a / 2}$ độ.` };
  } },
  { key: "9-doanh-thu", topic: "Toán tối ưu", make(d) {
    const [P, N, k, x] = d.pick([[50, 60, 2, 10], [80, 60, 2, 25], [60, 40, 2, 20], [40, 80, 4, 10], [60, 80, 4, 20]]);
    return { statement: `Một cửa hàng bán áo giá $${P}$ nghìn đồng thì mỗi tuần bán được $${N}$ chiếc. Cứ giảm giá $1$ nghìn đồng thì bán thêm được $${k}$ chiếc. Bán giá bao nhiêu nghìn đồng để doanh thu mỗi tuần lớn nhất?`, answer: P - x,
      solution: `Giảm $x$ nghìn đồng thì doanh thu là $(${P} - x)(${N} + ${k}x) = ${(P - x) * (N + k * x)} - ${k}(x - ${x})^2$. Lớn nhất khi $x = ${x}$, tức bán giá $${P - x}$ nghìn đồng.` };
  } },
];

type Part = 1 | 2 | 3;
const makers = new Map<string, { part: Part; maker: Maker<ExamQuestion> }>();
for (const [part, list] of [[1, PART1], [1, PART1_11], [2, PART2], [3, PART3], [3, PART3_11], [3, PART3_9]] as [Part, Maker<ExamQuestion>[]][]) for (const maker of list) makers.set(maker.key, { part, maker });

export const isKey = (key: string) => makers.has(key);
export const topicOf = (key: string) => makers.get(key)!.maker.topic;
export function makeQuestion({ key, seed }: Ref): ExamQuestion {
  const { part, maker } = makers.get(key)!;
  return { ...maker.make(new Dice(seed)), key, seed, topic: maker.topic, part } as ExamQuestion;
}

/** Rút lần lượt các dạng đã xáo cho tới đủ số câu, không để hai câu trùng đề. */
function draw(d: Dice, keys: string[], count: number): Ref[] {
  const out: Ref[] = [], used = new Set<string>();
  while (out.length < count) for (const key of d.shuffle(keys)) {
    if (out.length === count) break;
    for (let tries = 0; tries < 20; tries++) {
      const ref = { key, seed: d.int(1, 2 ** 31 - 2) }, text = makeQuestion(ref).statement;
      if (used.has(text)) continue;
      used.add(text);
      out.push(ref);
      break;
    }
  }
  return out;
}
const keysOf = (...lists: { key: string }[][]) => lists.flat().map((m) => m.key);
const pool = (kind: ExamKind, parts: Part[]) => [...makers].filter(([, m]) => parts.includes(m.part) && EXAMS[kind].topics.includes(m.maker.topic)).map(([key]) => key);

export function examRefs(kind: ExamKind, seed: number): Ref[] {
  const d = new Dice(seed), one = (...keys: string[]) => ({ key: d.pick(keys), seed: d.int(1, 2 ** 31 - 2) });
  if (kind === "thpt") return keysOf(PART1, PART2, PART3).map((key) => one(key));
  if (kind === "hsa") return [...draw(d, pool(kind, [1]), 35), ...draw(d, pool(kind, [3]), 15)];
  return [one("9-the-so"), one("9-tan-so"), one("9-gia-tri"), one("9-rut-gon"), one("9-mua-hang", "9-vuot-muc"), one("9-chuyen-dong"), one("9-viete", "9-parabol"), one("9-tham-so"), one("9-hinh-tru", "9-hinh-non"), one("9-tiep-tuyen"), one("9-goc-noi-tiep"), one("9-doanh-thu")];
}

/** Năm câu ngắn, ưu tiên các chủ đề em còn yếu. */
export function practiceRefs(kind: ExamKind, seed: number, topics: Topic[], count = 5): Ref[] {
  const d = new Dice(seed), keys = pool(kind, [1, 3]), wanted = keys.filter((key) => topics.includes(topicOf(key)));
  // Chỉ chọn một chủ đề thì cả năm câu đều thuộc chủ đề đó.
  if (topics.length === 1 && wanted.length) return draw(d, wanted, count);
  const first = draw(d, wanted.length ? wanted : keys, Math.min(count, wanted.length || count));
  return [...first, ...draw(d, keys.filter((key) => !wanted.includes(key)), count - first.length)];
}

/** Kiểm tra đầu vào: mỗi chủ đề của kỳ thi ít nhất một câu. */
export function placementRefs(kind: ExamKind, seed: number): Ref[] {
  const d = new Dice(seed), keys = pool(kind, [1, 3]);
  const each = EXAMS[kind].topics.map((t) => ({ key: d.pick(keys.filter((key) => topicOf(key) === t)), seed: d.int(1, 2 ** 31 - 2) }));
  return each.length >= 10 ? each : [...each, ...draw(d, keys.filter((key) => !each.some((e) => e.key === key)), 10 - each.length)];
}

export const similar = (ref: Ref): Ref => {
  const old = makeQuestion(ref).statement;
  for (let i = 1; i < 50; i++) { const next = { key: ref.key, seed: ((ref.seed + i * 7919) % (2 ** 31 - 2)) + 1 }; if (makeQuestion(next).statement !== old) return next; }
  return ref;
};

/** Tỉ trọng điểm của từng chủ đề trong một kỳ thi, tổng bằng 1. */
export function weights(kind: ExamKind): Map<Topic, number> {
  const out = new Map<Topic, number>(EXAMS[kind].topics.map((t) => [t, 0]));
  let total = 0;
  for (let seed = 1; seed <= 6; seed++) for (const ref of examRefs(kind, seed)) { const q = makeQuestion(ref), p = kind === "thpt" ? grade(q, undefined).max : 1; out.set(q.topic, out.get(q.topic)! + p); total += p; }
  for (const [t, v] of out) out.set(t, v / total);
  return out;
}

export function parseAnswer(text: string): number | null {
  const s = text.trim().replace(/\s/g, "").replace(",", ".").replace("−", "-");
  const m = s.match(/^(-?\d+(?:\.\d+)?)(?:\/(\d+(?:\.\d+)?))?$/);
  if (!m) return null;
  const v = Number(m[1]) / (m[2] ? Number(m[2]) : 1);
  return Number.isFinite(v) ? v : null;
}

export function grade(q: ExamQuestion, r: Response): { points: number; max: number; ok: boolean } {
  if (q.part === 1) { const ok = r === q.answer; return { points: ok ? 0.25 : 0, max: 0.25, ok }; }
  if (q.part === 2) {
    const right = q.claims.filter((c, i) => Array.isArray(r) && r[i] === c.truth).length;
    return { points: [0, 0.1, 0.25, 0.5, 1][right], max: 1, ok: right === 4 };
  }
  const given = typeof r === "string" ? parseAnswer(r) : null;
  const ok = given !== null && Math.abs(given - q.answer) < 1e-6;
  return { points: ok ? 0.5 : 0, max: 0.5, ok };
}

/** Điểm cả bài theo thang của kỳ thi: HSA phần Toán tính 50 điểm, còn lại thang 10. */
export function score(kind: ExamKind, questions: ExamQuestion[], responses: Response[]): { got: number; of: number } {
  const marks = questions.map((q, i) => grade(q, responses[i]));
  if (kind === "thpt") return { got: Math.round(marks.reduce((s, m) => s + m.points, 0) * 100) / 100, of: 10 };
  const right = marks.filter((m) => m.ok).length;
  return kind === "hsa" ? { got: right, of: 50 } : { got: Math.round((right / questions.length) * 100) / 10, of: 10 };
}
