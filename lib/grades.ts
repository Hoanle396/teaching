/** Phạm vi kiến thức theo Chương trình GDPT 2018, để thầy không dùng công thức em chưa học. */
export const GRADES = [9, 10, 11, 12] as const;
export type Grade = (typeof GRADES)[number];

const SCOPE: Record<Grade, string> = {
  9: "Em học lớp 9. Được dùng: căn thức, phương trình và hệ phương trình bậc nhất, phương trình bậc hai, định lí Viète, hàm số y = ax^2, tỉ số lượng giác của góc nhọn, đường tròn, hình trụ, hình nón, hình cầu, tần số và xác suất đơn giản. KHÔNG dùng: đạo hàm, tích phân, vectơ, tọa độ Oxyz, logarit, lượng giác góc bất kì, tổ hợp, số phức. Muốn dùng bất đẳng thức Cauchy thì phải chứng minh lại bằng hằng đẳng thức.",
  10: "Em học lớp 10. Được dùng: mệnh đề, tập hợp, bất phương trình bậc nhất hai ẩn, hàm số và bất phương trình bậc hai, hệ thức lượng trong tam giác, vectơ và tọa độ trong mặt phẳng, ba đường conic, tổ hợp, nhị thức Newton, xác suất cổ điển, thống kê không ghép nhóm. KHÔNG dùng: đạo hàm, tích phân, cấp số, logarit, lượng giác góc bất kì, hình không gian, Oxyz, số phức.",
  11: "Em học lớp 11. Được dùng: kiến thức lớp 10, lượng giác, dãy số, cấp số cộng, cấp số nhân, giới hạn, hàm số liên tục, mũ và logarit, đạo hàm, quan hệ song song và vuông góc trong không gian, xác suất với biến cố độc lập. KHÔNG dùng: nguyên hàm, tích phân, khảo sát hàm số bằng đạo hàm, tọa độ Oxyz, xác suất có điều kiện, số phức.",
  12: "Em học lớp 12. Được dùng: toàn bộ kiến thức lớp 10, 11 và đạo hàm để khảo sát hàm số, nguyên hàm, tích phân, vectơ và tọa độ Oxyz, xác suất có điều kiện, công thức Bayes, thống kê ghép nhóm. KHÔNG dùng số phức, quy tắc L'Hôpital hay kiến thức đại học. Tích phân thì ưu tiên bảng nguyên hàm; đổi biến và từng phần chỉ dùng khi không còn cách khác, và phải giải thích từ đầu.",
};

export const scope = (grade: Grade) => `${SCOPE[grade]} Nếu bài không giải được trong phạm vi đó, nói rõ bài cần kiến thức nào em chưa học.`;
export const isGrade = (g: unknown): g is Grade => GRADES.some((x) => x === g);
