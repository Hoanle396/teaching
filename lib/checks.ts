import { parseExpr } from "./expr.ts";

export type Check = { kind: string; args: string[]; claimed: string[]; line: string };
export type CheckResult = { ok: boolean | null; actual: string };

/** Số đối số của từng loại phép tính AI được khai để máy tính lại. */
const ARITY: Record<string, number> = { tichphan: 3, nguyenham: 1, daoham: 1, gioihan: 2, max: 3, min: 3, nghiem: 1, giatri: 1 };

export const CHECK_PROMPT = `Cuối cùng, khai từ một đến năm phép tính quyết định đáp án để máy tính lại, mỗi phép một dòng, viết hàm kiểu máy tính (x^2, 3*x, sqrt(x), ln(x), e^x, pi, oo), không dùng $:
KIEMTRA tichphan | hàm theo x | cận dưới | cận trên | = kết quả
KIEMTRA nguyenham | hàm | = nguyên hàm (bỏ C)
KIEMTRA daoham | hàm | = đạo hàm
KIEMTRA gioihan | hàm | x tiến tới | = kết quả
KIEMTRA max | hàm | đầu đoạn | cuối đoạn | = giá trị lớn nhất (hoặc min)
KIEMTRA nghiem | vế trái (vế phải bằng 0) | = nghiệm 1; nghiệm 2
KIEMTRA giatri | biểu thức số, thay số từ đề vào | = kết quả
Với bài hình không gian, xác suất, thống kê thì dùng giatri. Đừng khai phép hiển nhiên như giatri | 2 | = 2.`;

export function parseChecks(text: string): { checks: Check[]; rest: string } {
  const checks: Check[] = [];
  const rest = text.split("\n").filter((line) => {
    const m = line.trim().replace(/^[-*`\s]+|[`]+$/g, "").match(/^KIEMTRA:?\s+([a-z]+)\s*\|(.+)\|\s*=\s*(.+)$/i);
    if (!m) return !/^\W*KIEMTRA/i.test(line);
    const kind = m[1].toLowerCase();
    try {
      const args = m[2].split("|").map((s) => parseExpr(s.replaceAll("$", "")).python);
      const claimed = m[3].split(";").map((s) => parseExpr(s.replaceAll("$", "").replace(/[.\s]+$/, "")).python);
      if (ARITY[kind] === args.length && checks.length < 5) checks.push({ kind, args, claimed, line: m[0] });
    } catch {
      // Dòng khai sai cú pháp thì không kiểm được, coi như không khai.
    }
    return false;
  });
  return { checks, rest: rest.join("\n").trim() };
}
