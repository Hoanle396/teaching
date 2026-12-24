"use client";

import type { ReactNode } from "react";
import { BackIcon, ChartIcon, EyeIcon, GearIcon, HomeIcon, PenIcon, RetryIcon } from "./icons";
import { Teacher } from "./teacher";

export type Tab = "hom-nay" | "luyen-de" | "so-loi-sai" | "tien-do";
export const TABS: { id: Tab; label: string; icon: ReactNode }[] = [
  { id: "hom-nay", label: "Hôm nay", icon: <HomeIcon /> },
  { id: "luyen-de", label: "Luyện đề", icon: <PenIcon /> },
  { id: "so-loi-sai", label: "Sổ lỗi sai", icon: <RetryIcon /> },
  { id: "tien-do", label: "Tiến độ", icon: <ChartIcon /> },
];
const still = () => 0;

/** Khung chung của mọi trang: cùng thanh điều hướng, cùng nền, nội dung luôn nằm bên phải. */
export function Shell({ tab, due = 0, slim = false, onGo, onSettings, children }: { tab?: Tab; due?: number; slim?: boolean; onGo?(tab: Tab): void; onSettings?(): void; children: ReactNode }) {
  return (
    <div className={slim ? "app shell slim" : "app shell"}>
      <aside className="rail">
        <a className="brand" href="/"><Teacher phase="off" listening={false} level={still} /><b>Thầy Toán</b></a>
        <nav aria-label="Mục chính">{TABS.map((t) => (
          <a key={t.id} href={`/#${t.id}`} aria-current={tab === t.id ? "page" : undefined} title={t.label} onClick={(e) => { if (onGo) { e.preventDefault(); onGo(t.id); } }}>
            {t.icon}<span>{t.label}</span>{t.id === "so-loi-sai" && due > 0 && <em aria-label={`${due} câu tới hạn`}>{due}</em>}
          </a>
        ))}</nav>
        {onSettings && <button className="gear" title="Cài đặt" onClick={onSettings}><GearIcon /><span>Cài đặt</span></button>}
      </aside>
      <div className="view">{children}</div>
    </div>
  );
}

/** Khung của thanh tra dùng chung hình dáng, chỉ khác mục điều hướng. */
export function InspectorShell({ children }: { children: ReactNode }) {
  return (
    <div className="app shell">
      <aside className="rail">
        <a className="brand" href="/thanh-tra"><Teacher phase="off" listening={false} level={still} /><b>Thanh tra</b></a>
        <nav aria-label="Mục chính"><a href="/thanh-tra" aria-current="page"><EyeIcon /><span>Buổi học</span></a><a href="/"><HomeIcon /><span>Trang học sinh</span></a></nav>
      </aside>
      <div className="view">{children}</div>
    </div>
  );
}

export function Head({ title, note, onBack, back = "Quay lại", children }: { title: ReactNode; note?: ReactNode; onBack?(): void; back?: string; children?: ReactNode }) {
  return (
    <header className="head">
      {onBack && <button className="back" onClick={onBack} aria-label={back} title={back}><BackIcon /></button>}
      <div><h1>{title}</h1>{note && <p>{note}</p>}</div>
      {children && <div className="acts">{children}</div>}
    </header>
  );
}
