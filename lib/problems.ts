export type Problem = { id: number; topic: string; statement: string; answer: string };

/** 20 câu tự soạn để thử giọng, phủ các dạng ký hiệu của Toán 12. Không lấy từ đề hay sách có bản quyền. */
export const PROBLEMS: Problem[] = [
  { id: 1, topic: "Đơn điệu", statement: "Tìm khoảng nghịch biến của hàm số $y = x^3 - 3x^2 + 2$.", answer: "$(0; 2)$" },
  { id: 2, topic: "Cực trị", statement: "Tìm giá trị cực đại của hàm số $y = -x^4 + 2x^2 + 1$.", answer: "$2$" },
  { id: 3, topic: "Lớn nhất, nhỏ nhất", statement: "Tìm giá trị lớn nhất của hàm số $f(x) = x + \\frac{4}{x}$ trên đoạn $[1; 3]$.", answer: "$5$" },
  { id: 4, topic: "Tiệm cận", statement: "Tìm tiệm cận ngang của đồ thị hàm số $y = \\frac{2x - 1}{x + 3}$.", answer: "$y = 2$" },
  { id: 5, topic: "Tiệm cận xiên", statement: "Tìm tiệm cận xiên của đồ thị hàm số $y = \\frac{x^2 + 2x + 3}{x + 1}$.", answer: "$y = x + 1$" },
  { id: 6, topic: "Tham số", statement: "Tìm $m$ để hàm số $y = x^3 - 3mx + 1$ có hai điểm cực trị.", answer: "$m > 0$" },
  { id: 7, topic: "Nguyên hàm", statement: "Tìm nguyên hàm $\\int (3x^2 + \\cos x)\\,dx$.", answer: "$x^3 + \\sin x + C$" },
  { id: 8, topic: "Tích phân", statement: "Tính $\\int_0^1 x^2\\,dx$.", answer: "$\\frac{1}{3}$" },
  { id: 9, topic: "Tích phân", statement: "Tính $\\int_0^{\\ln 2} e^{2x}\\,dx$.", answer: "$\\frac{3}{2}$" },
  { id: 10, topic: "Tích phân", statement: "Tính $\\int_1^e \\frac{1}{x}\\,dx$.", answer: "$1$" },
  { id: 11, topic: "Diện tích", statement: "Tính diện tích hình phẳng giới hạn bởi hai đường $y = x^2$ và $y = 2x$.", answer: "$\\frac{4}{3}$" },
  { id: 12, topic: "Thể tích", statement: "Quay hình phẳng giới hạn bởi $y = \\sqrt{x}$, trục hoành và $x = 4$ quanh trục hoành. Tính thể tích khối tròn xoay.", answer: "$8\\pi$" },
  { id: 13, topic: "Vectơ", statement: "Cho $\\vec{a} = (1; 2; -2)$ và $\\vec{b} = (2; -1; 3)$. Tính $\\vec{a} \\cdot \\vec{b}$.", answer: "$-6$" },
  { id: 14, topic: "Mặt phẳng", statement: "Viết phương trình mặt phẳng đi qua $M(1; 0; -2)$ và có vectơ pháp tuyến $\\vec{n} = (2; -1; 1)$.", answer: "$2x - y + z = 0$" },
  { id: 15, topic: "Khoảng cách", statement: "Tính khoảng cách từ $A(1; 2; 3)$ đến mặt phẳng $(P)$ có phương trình $2x - 2y + z + 5 = 0$.", answer: "$2$" },
  { id: 16, topic: "Mặt cầu", statement: "Tìm bán kính mặt cầu $(x - 1)^2 + (y + 2)^2 + z^2 = 9$.", answer: "$3$" },
  { id: 17, topic: "Đường thẳng", statement: "Tìm một vectơ chỉ phương của đường thẳng $\\frac{x - 1}{2} = \\frac{y + 3}{-1} = \\frac{z}{4}$.", answer: "$(2; -1; 4)$" },
  { id: 18, topic: "Xác suất có điều kiện", statement: "Cho $P(B) = 0{,}5$ và $P(A \\cap B) = 0{,}2$. Tính $P(A|B)$.", answer: "$0{,}4$" },
  { id: 19, topic: "Xác suất toàn phần", statement: "Cho $P(B) = 0{,}6$, $P(A|B) = 0{,}5$ và $P(A|\\overline{B}) = 0{,}25$. Tính $P(A)$.", answer: "$0{,}4$" },
  { id: 20, topic: "Thống kê", statement: "Một mẫu số liệu có phương sai bằng $6{,}25$. Tính độ lệch chuẩn của mẫu số liệu đó.", answer: "$2{,}5$" },
];
