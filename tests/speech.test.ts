import assert from "node:assert/strict";
import { test } from "node:test";
import { PROBLEMS } from "../lib/problems.ts";
import { SentenceSplitter } from "../lib/sentences.ts";
import { toSpeech } from "../lib/spoken-math.ts";

const cases: [string, string][] = [
  ["\\int_0^1 x^2\\,dx", "tích phân từ 0 đến 1 của x bình, đê x"],
  ["\\int_0^{\\ln 2} e^{2x}\\,dx", "tích phân từ 0 đến lốc nê pe 2 của e mũ 2 x, đê x"],
  ["\\int f(x)\\,\\mathrm{d}x", "nguyên hàm của f x, đê x"],
  ["y = -x^4 + 2x^2 + 1", "y bằng âm x mũ 4 cộng 2 x bình cộng 1"],
  ["f'(x) = 0", "f phẩy x bằng 0"],
  ["y'' > 0", "y hai phẩy lớn hơn 0"],
  ["\\frac{1}{3}", "1 phần 3"],
  ["\\frac{2x - 1}{x + 3}", "phân số tử là 2 x trừ 1, mẫu là x cộng 3"],
  ["\\sqrt{x}", "căn bậc hai của x"],
  ["\\lim_{x \\to +\\infty} f(x)", "giới hạn khi x tiến tới dương vô cực của f x"],
  ["(-\\infty; 2)", "khoảng từ âm vô cực đến 2"],
  ["[1; 3]", "đoạn từ 1 đến 3"],
  ["M(1; 0; -2)", "M có tọa độ 1, 0, âm 2"],
  ["\\vec{a} = (1; 2; -2)", "vectơ a bằng 1, 2, âm 2"],
  ["(x - 1)^2", "mở ngoặc x trừ 1 đóng ngoặc, tất cả bình phương"],
  ["P(A|\\overline{B}) = 0{,}25", "xác suất của A với điều kiện B ngang bằng 0 phẩy 25"],
  ["|x|", "giá trị tuyệt đối của x"],
  ["\\log_2 x", "lốc cơ số 2 của x"],
  ["\\left.\\frac{x^3}{3}\\right|_0^1", "phân số tử là x mũ 3, mẫu là 3, thế cận từ 0 đến 1"],
];
for (const [latex, expected] of cases) {
  test(`đọc ${latex}`, () => assert.deepEqual(toSpeech(`$${latex}$`), { text: expected, unknown: [] }));
}

test("20 câu đều đọc được, không còn ký hiệu LaTeX", () => {
  for (const p of PROBLEMS) {
    for (const source of [p.statement, p.answer]) {
      const { text, unknown } = toSpeech(source);
      assert.deepEqual(unknown, [], `câu ${p.id}`);
      assert.doesNotMatch(text, /[\\${}^_=|]/, `câu ${p.id}: ${text}`);
    }
  }
});

test("không lặp tên đã nêu trước công thức, và giữ ngoặc của biểu thức dưới dấu nguyên hàm", () => {
  assert.equal(toSpeech("trên đoạn $[1; 3]$").text, "trên đoạn từ 1 đến 3");
  assert.equal(toSpeech("pháp tuyến là vectơ $\\vec{n}$ nhé").text, "pháp tuyến là vectơ n nhé");
  assert.equal(toSpeech("Tìm nguyên hàm $\\int (2x + 1)\\,dx$").text, "Tìm nguyên hàm của mở ngoặc 2 x cộng 1 đóng ngoặc, đê x");
});

test("lệnh lạ được báo lại", () => assert.deepEqual(toSpeech("$\\oiint x$").unknown, ["\\oiint"]));

test("tách câu đúng khi stream từng ký tự, không cắt trong công thức", () => {
  const source = "Ta có $f(x) = 0. 5$ nhé. Em thử tính xem?\nTiếp nào";
  const s = new SentenceSplitter();
  const out = [...source].flatMap((c) => s.push(c)).concat(s.flush());
  assert.deepEqual(out, ["Ta có $f(x) = 0. 5$ nhé.", "Em thử tính xem?", "Tiếp nào"]);
});
