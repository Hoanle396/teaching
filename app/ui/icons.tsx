const line = { viewBox: "0 0 24 24", fill: "none", stroke: "currentColor", strokeWidth: 2, strokeLinecap: "round", strokeLinejoin: "round", "aria-hidden": true } as const;

export const MicIcon = ({ on }: { on: boolean }) => <svg {...line}><path d="M12 3a3 3 0 0 0-3 3v5a3 3 0 0 0 6 0V6a3 3 0 0 0-3-3ZM6 11a6 6 0 0 0 12 0M12 17v4" />{!on && <path d="M4 4l16 16" />}</svg>;
export const SoundIcon = ({ on }: { on: boolean }) => <svg {...line}><path d="M4 9.5v5h3.5l4.5 4v-13l-4.5 4Z" />{on ? <path d="M15.5 9a4 4 0 0 1 0 6M18 6.5a8 8 0 0 1 0 11" /> : <path d="M16 9.5l5 5M21 9.5l-5 5" />}</svg>;
export const BookIcon = () => <svg {...line}><path d="M4 5a2 2 0 0 1 2-2h13v18H6a2 2 0 0 1-2-2ZM8 3v18M12 8h4M12 12h4" /></svg>;
export const StopIcon = () => <svg {...line}><rect x="6.5" y="6.5" width="11" height="11" rx="2" fill="currentColor" /></svg>;
export const HomeIcon = () => <svg {...line}><path d="M4 11l8-7 8 7v8a1.5 1.5 0 0 1-1.5 1.500h-13A1.5 1.5 0 0 1 4 19ZM9.5 20.500V14h5v6.5" /></svg>;
export const PenIcon = () => <svg {...line}><path d="M6 3h9l4 4v14H6ZM15 3v4h4M9.5 12h6M9.5 16h4" /></svg>;
export const RetryIcon = () => <svg {...line}><path d="M4 12a8 8 0 1 0 2.6-5.900M4 4v4.500h4.500M12 8v4.500l3 1.8" /></svg>;
export const ChartIcon = () => <svg {...line}><path d="M4 20h16M7 16v-4M12 16V7M17 16v-6" /></svg>;
export const GearIcon = () => <svg {...line}><path d="M4 7h9M17 7h3M4 17h3M11 17h9" /><circle cx="15" cy="7" r="2" /><circle cx="9" cy="17" r="2" /></svg>;
export const UploadIcon = () => <svg {...line}><path d="M12 16V5M7.5 9.500L12 5l4.5 4.500M5 19h14" /></svg>;
export const BackIcon = () => <svg {...line}><path d="M14.5 5.500L8 12l6.5 6.5" /></svg>;
export const EyeIcon = () => <svg {...line}><path d="M2.5 12S6 5.5 12 5.5 21.5 12 21.5 12 18 18.5 12 18.5 2.5 12 2.5 12Z" /><circle cx="12" cy="12" r="2.8" /></svg>;
