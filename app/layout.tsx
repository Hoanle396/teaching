import type { Metadata, Viewport } from "next";
import { Be_Vietnam_Pro, Patrick_Hand } from "next/font/google";
import "katex/dist/katex.min.css";
import "./globals.css";

const font = Be_Vietnam_Pro({ subsets: ["vietnamese", "latin"], weight: ["400", "500", "700"] });
const chalk = Patrick_Hand({ subsets: ["vietnamese", "latin"], weight: "400", variable: "--chalk-font" });
export const metadata: Metadata = { title: "Thầy Toán", robots: { index: false } };
export const viewport: Viewport = { width: "device-width", initialScale: 1 };

export default function Layout({ children }: { children: React.ReactNode }) {
  return <html lang="vi"><body className={`${font.className} ${chalk.variable}`}>{children}</body></html>;
}
