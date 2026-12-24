import { TOPICS } from "./exam.ts";
import { isImage, type ProblemFile } from "./tutor.ts";

export const SUMMARY_PROMPT = `Bạn đọc lại một buổi gia sư Toán và ghi nhận xét ngắn cho người phụ trách. Chỉ dựa vào lời em nói và lời thầy nhận xét bài em nộp; nếu em nói quá ít để kết luận thì viết "Không có".

Viết đúng các dòng sau, công thức đặt trong $...$:
CHỦ ĐỀ: một trong: ${TOPICS.join(" / ")}
TÓM TẮT: một hoặc hai câu về việc em đã làm được tới đâu
NẮM ĐƯỢC: một điều em đã tự làm đúng (lặp dòng này tối đa 3 lần)
CÒN VƯỚNG: một chỗ em hiểu sai hoặc chưa làm được (lặp dòng này tối đa 3 lần)`;

/** FreeAI chỉ chọn mô hình tốt khi có ảnh, nên trang gửi kèm ảnh đề. */
export const drawnCardNeeded = (image: unknown): ProblemFile | undefined => (isImage(image as ProblemFile | null) ? (image as ProblemFile) : undefined);
