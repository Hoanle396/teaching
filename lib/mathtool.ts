import { execFile } from "node:child_process";
import { existsSync } from "node:fs";
import path from "node:path";

/** Mỗi yêu cầu chạy trong một tiến trình riêng, quá giờ thì dừng: SymPy có thể nghĩ mãi với hàm khó. */
export function mathTool<T>(request: object): Promise<T> {
  const dir = path.join(/* turbopackIgnore: true */ process.cwd(), "voice-server");
  const python = path.join(dir, ".venv/bin/python");
  if (!existsSync(python)) return Promise.reject(new Error("Chưa cài công cụ toán. Chạy pnpm voice:setup."));
  return new Promise((resolve, reject) => {
    const child = execFile(python, ["-I", path.join(dir, "mathtool.py")], { timeout: 12_000, maxBuffer: 1_000_000, env: { NODE_ENV: process.env.NODE_ENV } }, (error, stdout) => {
      if (error) return reject(new Error("Công cụ toán không trả lời kịp."));
      try { resolve(JSON.parse(stdout) as T); } catch { reject(new Error("Công cụ toán trả về dữ liệu hỏng.")); }
    });
    child.stdin!.end(JSON.stringify(request));
  });
}
