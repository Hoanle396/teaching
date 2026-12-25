import { TOPICS } from "./exam.ts";
import { isImage, type ProblemFile } from "./tutor.ts";

export const SUMMARY_PROMPT = `Bạn đọc lại một buổi gia sư Toán và ghi nhận xét ngắn cho người phụ trách. Thầy giảng, em nghe và chỉ cần cho biết đã hiểu hay chưa, nên em không tự làm thì không tính là vướng. Chỉ dựa vào lời em nói và lời thầy nhận xét bài em nộp; "hiểu rồi" mới là lời em nói, chưa chứng tỏ em nắm được.

Viết đúng các dòng sau, công thức đặt trong $...$; riêng NẮM ĐƯỢC và CÒN VƯỚNG không có gì thì viết "Không có":
CHỦ ĐỀ: một trong: ${TOPICS.join(" / ")}
TÓM TẮT: một hoặc hai câu: buổi học đi tới đâu, em nói hiểu hay chưa hiểu ở đâu
NẮM ĐƯỢC: một điều em đã tự làm đúng (lặp dòng này tối đa 3 lần)
CÒN VƯỚNG: một chỗ em nói chưa hiểu, hiểu sai hoặc làm sai (lặp dòng này tối đa 3 lần)`;

/** FreeAI chỉ chọn mô hình tốt khi có ảnh, nên trang gửi kèm ảnh đề. */
export const drawnCardNeeded = (image: unknown): ProblemFile | undefined => (isImage(image as ProblemFile | null) ? (image as ProblemFile) : undefined);
