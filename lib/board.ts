import { casioGuide } from "./casio.ts";
import { parseExpr, parseFunction } from "./expr.ts";
import { SentenceSplitter } from "./sentences.ts";

export type Vec = [number, number, number];
export type Solid =
  | { type: "point"; name: string; at: Vec }
  | { type: "vector" | "line"; from: Vec; to: Vec; label: string }
  | { type: "plane"; normal: Vec; d: number; label: string }
  | { type: "sphere"; center: Vec; r: number };
export type BoardItem =
  | { kind: "write"; tex: string }
  | { kind: "note"; text: string }
  | { kind: "graph"; curves: string[]; from: number; to: number; shade?: [number, number]; points: [number, number][] }
  | { kind: "variation"; f: string }
  | { kind: "space"; objects: Solid[] }
  | { kind: "casio"; tool: string; args: string[] };

/** Phần nói cho thầy biết cách viết bảng, ghép vào lời dặn của gia sư. */
export const BOARD_PROMPT = `Em nhìn lên một tấm bảng trong lúc nghe thầy nói. Thầy viết và vẽ lên bảng bằng các lệnh đặt trong << >>, ngay TRƯỚC câu nói về nó. Lệnh không được đọc thành tiếng.
- <<viet: \\int_0^1 x^2\\,dx = \\frac{1}{3}>> viết một dòng công thức (LaTeX, không có dấu $).
- <<ghi: Bước 1. Tìm đạo hàm>> ghi một dòng chữ ngắn, tối đa 8 từ.
- <<dothi: x^2; 2*x | tu=-1 | den=3 | to=0,2 | diem=1,1>> vẽ đồ thị một hoặc hai hàm số; "to" tô vùng giữa đồ thị và trục hoành, hoặc giữa hai đồ thị, từ cận trái đến cận phải (chưa biết cận thì viết riêng chữ to, máy tự tìm giao điểm); "to" và "diem" không bắt buộc.
- <<bbt: x^3-3*x^2+2>> vẽ bảng biến thiên, máy tự tính.
- <<oxyz: A(1;2;-1); B(3;0;1); vecto A B; duong A B; matphang x-y+z=1; matcau I(0;0;0) r=2>> vẽ hình không gian.
- <<casio: ...>> hiện từng phím bấm trên máy Casio fx-580VN X, máy tự soạn phím và kết quả. Chọn đúng một mẫu:
  tích phân: <<casio: tichphan | x*e^x | 0 | 1>>
  đạo hàm tại một điểm: <<casio: daoham | x^3-3*x | 2>>
  giá trị hàm số: <<casio: giatri | x^3-3*x | 2>>
  phương trình bậc 2, 3, 4: <<casio: phuongtrinh | x^2-3*x+2>>
  phương trình khác, dò gần một số: <<casio: solve | ln(x)+x-2 | 1>>
  bảng giá trị (tìm lớn nhất, nhỏ nhất, đơn điệu) với đầu, cuối, bước: <<casio: bang | x^3-3*x | -2 | 2 | 0.5>>
  tích vô hướng: <<casio: vohuong | 1;2;-1 | 3;0;1>>
  tích có hướng: <<casio: cohuong | 1;2;-1 | 3;0;1>>
  tổ hợp, chỉnh hợp: <<casio: tohop | 10 | 3>>, <<casio: chinhhop | 10 | 3>>
  trung bình, phương sai, độ lệch chuẩn; mẫu ghép nhóm thì lấy giá trị đại diện, rồi đến tần số: <<casio: thongke | 1;3;5 | 3;5;2>>
Hễ em hỏi cách bấm máy và bài hợp một mẫu trên thì dùng lệnh casio NGAY trong lượt đó với số liệu của đề, không bắt em tính tay trước. Khi em không hỏi thì chỉ gợi ý bấm máy để kiểm tra lại sau khi em đã hiểu cách làm. Đừng tự đọc tên phím vì phím đã hiện trên bảng; nói ngắn gọn máy đang tính gì và đọc kết quả thế nào. Chỉ khi không mẫu nào hợp mới nói là thầy chưa có hướng dẫn. Em dùng máy khác fx-580VN X thì nhắc là phím có thể khác.
Trong casio, dothi và bbt viết hàm kiểu máy tính: x^2, 3*x, sqrt(x), ln(x), e^x, sin(x).
Mỗi lượt viết từ một đến ba dòng, dòng nào đặt ngay trước câu nói về dòng đó chứ đừng dồn xuống cuối lượt; đừng viết trước bước chưa giảng. Dòng đã có trên bảng thì chỉ nhắc tới, đừng viết lại. Khi hình giúp em hiểu nhanh hơn lời (diện tích, cực trị, vị trí trong không gian) thì hãy vẽ. Phương trình mặt phẳng, mặt cầu, hàm số đem vẽ phải lấy đúng từ đề hoặc từ lời giải của thầy, không tự nhẩm. Đừng nói "thầy viết lên bảng" cho mỗi lệnh.`;

const num = (s: string) => {
  const v = parseExpr(s).value({});
  if (!Number.isFinite(v)) throw new Error("Không phải số");
  return v;
};

/** Hai giao điểm ngoài cùng của hai đồ thị (hoặc của một đồ thị với trục hoành) trong khoảng đang vẽ. */
function crossings(curves: string[], from: number, to: number): [number, number] | undefined {
  const [f, g] = curves.map((c) => parseFunction(c));
  const gap = (x: number) => f.value({ x }) - (g?.value({ x }) ?? 0);
  const roots: number[] = [], N = 2000, step = (to - from) / N;
  for (let i = 0; i < N; i++) {
    let a = from + i * step, b = a + step;
    if (!(Number.isFinite(gap(a)) && Number.isFinite(gap(b))) || gap(a) * gap(b) > 0) continue;
    for (let k = 0; k < 40; k++) { const m = (a + b) / 2; if (gap(a) * gap(m) <= 0) b = m; else a = m; }
    const root = Math.round(a * 1e6) / 1e6;
    if (Math.abs(gap(root)) < 1e-3 && !roots.some((r) => Math.abs(r - root) < step * 2)) roots.push(root);
  }
  return roots.length >= 2 ? [roots[0], roots.at(-1)!] : undefined;
}

function parseSpace(body: string): Solid[] {
  const points = new Map<string, Vec>();
  const out: Solid[] = [];
  // Dấu ; vừa ngăn các hình vừa nằm trong tọa độ, nên chỉ tách ở ngoài ngoặc.
  for (const part of body.split(/;(?![^(]*\))/).map((p) => p.trim()).filter(Boolean)) {
    const point = part.match(/^(?:diem\s+)?([A-Z]'?)\s*\(([^;]+);([^;]+);([^;]+)\)$/);
    const pair = part.match(/^(vecto|duong)\s+([A-Z]'?)\s*([A-Z]'?)$/);
    const plane = part.match(/^matphang\s+(.+)=(.+)$/);
    const sphere = part.match(/^matcau\s+([A-Z]'?)\s*\(([^;]+);([^;]+);([^;]+)\)\s*[|,]?\s*r\s*=\s*(.+)$/);
    if (sphere) {
      const center: Vec = [num(sphere[2]), num(sphere[3]), num(sphere[4])];
      const r = num(sphere[5]);
      if (r <= 0) throw new Error("Bán kính phải dương");
      points.set(sphere[1], center);
      out.push({ type: "sphere", center, r }, { type: "point", name: sphere[1], at: center });
    } else if (point) {
      const at: Vec = [num(point[2]), num(point[3]), num(point[4])];
      points.set(point[1], at);
      out.push({ type: "point", name: point[1], at });
    } else if (pair) {
      const from = points.get(pair[2]), to = points.get(pair[3]);
      if (!from || !to) throw new Error("Điểm chưa có tọa độ");
      out.push({ type: pair[1] === "vecto" ? "vector" : "line", from, to, label: pair[2] + pair[3] });
    } else if (plane) {
      const g = parseExpr(`(${plane[1]})-(${plane[2]})`);
      if ([...g.vars].some((v) => !"xyz".includes(v))) throw new Error("Mặt phẳng chỉ có x, y, z");
      const at = (x: number, y: number, z: number) => g.value({ x, y, z });
      const d = at(0, 0, 0);
      const normal: Vec = [at(1, 0, 0) - d, at(0, 1, 0) - d, at(0, 0, 1) - d];
      const linear = Math.abs(at(2, 3, 5) - (2 * normal[0] + 3 * normal[1] + 5 * normal[2] + d)) < 1e-6;
      if (!linear || normal.every((n) => Math.abs(n) < 1e-9)) throw new Error("Không phải mặt phẳng");
      out.push({ type: "plane", normal, d, label: part.replace(/^matphang\s+/, "") });
    } else throw new Error(`Không hiểu: ${part}`);
  }
  if (!out.length) throw new Error("Hình trống");
  return out;
}

/** Đọc một lệnh vẽ; trả về null nếu lệnh hỏng để bảng không hiện hình sai. */
export function parseCommand(raw: string): BoardItem | null {
  const m = raw.trim().match(/^(viet|ghi|dothi|bbt|oxyz|casio)\s*:\s*([\s\S]+)$/i);
  if (!m) return null;
  const body = m[2].trim();
  try {
    switch (m[1].toLowerCase()) {
      case "viet": return { kind: "write", tex: body.replace(/^\$+|\$+$/g, "").trim() };
      case "ghi": return { kind: "note", text: body.slice(0, 120) };
      case "bbt": return { kind: "variation", f: (parseFunction(body), body) };
      case "casio": {
        const [tool, ...args] = body.split("|").map((s) => s.trim());
        casioGuide(tool.toLowerCase(), args);
        return { kind: "casio", tool: tool.toLowerCase(), args };
      }
      case "oxyz": return { kind: "space", objects: parseSpace(body) };
      default: {
        const [functions, ...rest] = body.split("|").map((s) => s.trim());
        const curves = functions.split(";").map((s) => s.trim()).filter(Boolean).slice(0, 3);
        curves.forEach(parseFunction);
        const options = Object.fromEntries(rest.map((r) => r.split("=").map((s) => s.trim())));
        const pair = (s: string) => {
          const v = s.replace(/[()]/g, "").split(/[,;]/).map(num);
          if (v.length !== 2) throw new Error("Cần hai số");
          return v as [number, number];
        };
        const given = options.to ? pair(options.to) : undefined;
        const from = options.tu ? num(options.tu) : given ? given[0] - 1 : -4;
        const to = options.den ? num(options.den) : given ? given[1] + 1 : 4;
        // AI hay viết "to" mà quên cận; khi đó tô phần nằm giữa các giao điểm.
        const shade = given ?? ("to" in options && from < to ? crossings(curves, from, to) : undefined);
        if (!curves.length || !(from < to) || to - from > 200 || (shade && !(shade[0] < shade[1]))) return null;
        const points = rest.filter((r) => /^diem\s*=/.test(r)).map((r) => pair(r.slice(r.indexOf("=") + 1)));
        return { kind: "graph", curves, from, to, shade, points };
      }
    }
  } catch {
    return null;
  }
}

export type Beat = { say: string } | { draw: BoardItem };

/** Tách dòng chữ stream thành câu nói và lệnh vẽ, đúng thứ tự thầy viết ra. */
export class BeatSplitter {
  private buffer = "";
  private sentences = new SentenceSplitter();

  push(chunk: string): Beat[] {
    this.buffer += chunk;
    const out: Beat[] = [];
    for (;;) {
      const open = this.buffer.indexOf("<<");
      if (open < 0) {
        // Giữ lại dấu < cuối cùng, có thể là nửa đầu của <<.
        const keep = this.buffer.endsWith("<") ? 1 : 0;
        const text = this.buffer.slice(0, this.buffer.length - keep);
        this.buffer = this.buffer.slice(text.length);
        out.push(...this.sentences.push(text).map((say) => ({ say })));
        return out;
      }
      out.push(...this.sentences.push(this.buffer.slice(0, open)).map((say) => ({ say })));
      const close = this.buffer.indexOf(">>", open);
      this.buffer = this.buffer.slice(open);
      if (close < 0) return out;
      const item = parseCommand(this.buffer.slice(2, close - open));
      if (item) out.push({ draw: item });
      this.buffer = this.buffer.slice(close - open + 2);
    }
  }

  flush(): Beat[] {
    // Lệnh bị cắt giữa chừng thì bỏ, không đọc thành tiếng.
    if (this.buffer.startsWith("<")) this.buffer = "";
    return [...this.sentences.push(this.buffer), ...this.sentences.flush()].map((say) => ({ say }));
  }
}

/** Lời nói không kèm lệnh vẽ, để làm phụ đề và đưa cho thanh tra. */
export const spokenOnly = (text: string) => text.replace(/<<[\s\S]*?(?:>>|$)/g, "").replace(/<$/, "").replace(/[ \t]{2,}/g, " ").trim();

/** Các công thức đáng ghi khi thầy quên dùng lệnh viết bảng. */
export function formulasIn(sentence: string): BoardItem[] {
  return [...sentence.matchAll(/\$([^$]+)\$/g)].map((m) => m[1].trim())
    .filter((f) => /[=<>]|\\(frac|int|lim|sqrt|le|ge|Rightarrow)\b/.test(f)).map((tex) => ({ kind: "write", tex }));
}
