import { FILE_TYPES, type ProblemFile } from "./tutor";

const LONGEST_SIDE = 2000;
export const MAX_PAGES = 6;

/** Đổi tệp em gửi thành các ảnh đọc được: PDF thành từng trang, ảnh chụp được thu nhỏ. */
export async function toImages(file: File): Promise<File[]> {
  if (file.type === "application/pdf" || /\.pdf$/i.test(file.name)) return pdfPages(file);
  if (/\.docx?$/i.test(file.name)) throw new Error("Thầy chưa mở được tệp Word. Em lưu thành PDF hoặc chụp màn hình rồi gửi lại nhé.");
  return [await shrink(file)];
}

async function pdfPages(file: File): Promise<File[]> {
  const pdfjs = await import("pdfjs-dist");
  pdfjs.GlobalWorkerOptions.workerSrc = new URL("pdfjs-dist/build/pdf.worker.min.mjs", import.meta.url).toString();
  const task = pdfjs.getDocument({ data: await file.arrayBuffer() });
  try {
    const pdf = await task.promise.catch(() => { throw new Error("Không mở được tệp PDF này. Tệp có thể bị hỏng hoặc có mật khẩu."); });
    if (pdf.numPages > MAX_PAGES) throw new Error(`Tệp có ${pdf.numPages} trang, thầy đọc được tối đa ${MAX_PAGES} trang một lần. Em chụp trang cần hỏi nhé.`);
    const pages: File[] = [];
    for (let n = 1; n <= pdf.numPages; n++) {
      const page = await pdf.getPage(n);
      const base = page.getViewport({ scale: 1 });
      const viewport = page.getViewport({ scale: LONGEST_SIDE / Math.max(base.width, base.height) });
      const canvas = document.createElement("canvas");
      canvas.width = Math.round(viewport.width);
      canvas.height = Math.round(viewport.height);
      await page.render({ canvas, viewport }).promise;
      pages.push(await toJpeg(canvas));
    }
    return pages;
  } finally {
    void task.destroy();
  }
}

async function toJpeg(canvas: HTMLCanvasElement): Promise<File> {
  const blob = await new Promise<Blob | null>((resolve) => canvas.toBlob(resolve, "image/jpeg", 0.88));
  if (!blob) throw new Error("Không xử lý được ảnh này.");
  return new File([blob], "de.jpg", { type: "image/jpeg" });
}

async function shrink(file: File): Promise<File> {
  const image = await createImageBitmap(file, { imageOrientation: "from-image" }).catch(() => null);
  if (!image) throw new Error("Không mở được tệp này. Em gửi ảnh JPG, PNG hoặc tệp PDF nhé.");
  const scale = Math.min(1, LONGEST_SIDE / Math.max(image.width, image.height));
  if (scale === 1 && file.size < 2_000_000 && FILE_TYPES.some((t) => t === file.type)) return file;
  const canvas = document.createElement("canvas");
  canvas.width = Math.round(image.width * scale);
  canvas.height = Math.round(image.height * scale);
  const context = canvas.getContext("2d")!;
  // Ảnh PNG trong suốt sẽ thành nền đen nếu đổi thẳng sang JPEG.
  context.fillStyle = "#fff";
  context.fillRect(0, 0, canvas.width, canvas.height);
  context.drawImage(image, 0, 0, canvas.width, canvas.height);
  return toJpeg(canvas);
}

export async function toProblemFile(file: File): Promise<ProblemFile> {
  const url = await new Promise<string>((resolve, reject) => {
    const reader = new FileReader();
    reader.onload = () => resolve(reader.result as string);
    reader.onerror = () => reject(new Error("Không đọc được ảnh này."));
    reader.readAsDataURL(file);
  });
  return { mediaType: file.type as ProblemFile["mediaType"], data: url.slice(url.indexOf(",") + 1) };
}

/** Vẽ đề gõ tay thành ảnh, vì FreeAI chỉ chọn mô hình nhanh và giảng đúng khi có ảnh. */
export function drawProblem(statement: string): ProblemFile {
  const canvas = document.createElement("canvas");
  const context = canvas.getContext("2d")!;
  const font = "24px sans-serif";
  context.font = font;
  const lines: string[] = [];
  for (const paragraph of statement.split("\n")) {
    let line = "";
    for (const word of paragraph.split(" ")) {
      if (line && context.measureText(`${line} ${word}`).width > 900) { lines.push(line); line = word; } else line = line ? `${line} ${word}` : word;
    }
    lines.push(line);
  }
  canvas.width = 960;
  canvas.height = lines.length * 36 + 60;
  context.fillStyle = "#fff";
  context.fillRect(0, 0, canvas.width, canvas.height);
  context.fillStyle = "#000";
  context.font = font;
  lines.forEach((l, i) => context.fillText(l, 30, 54 + i * 36));
  return { mediaType: "image/png", data: canvas.toDataURL("image/png").split(",")[1] };
}
