const line = { viewBox: "0 0 24 24", fill: "none", stroke: "currentColor", strokeWidth: 2, strokeLinecap: "round", strokeLinejoin: "round", "aria-hidden": true } as const;

export const MicIcon = ({ on }: { on: boolean }) => <svg {...line}><path d="M12 3a3 3 0 0 0-3 3v5a3 3 0 0 0 6 0V6a3 3 0 0 0-3-3ZM6 11a6 6 0 0 0 12 0M12 17v4" />{!on && <path d="M4 4l16 16" />}</svg>;
export const SoundIcon = ({ on }: { on: boolean }) => <svg {...line}><path d="M4 9.5v5h3.5l4.5 4v-13l-4.5 4Z" />{on ? <path d="M15.5 9a4 4 0 0 1 0 6M18 6.5a8 8 0 0 1 0 11" /> : <path d="M16 9.5l5 5M21 9.5l-5 5" />}</svg>;
export const BookIcon = () => <svg {...line}><path d="M4 5a2 2 0 0 1 2-2h13v18H6a2 2 0 0 1-2-2ZM8 3v18M12 8h4M12 12h4" /></svg>;
export const StopIcon = () => <svg {...line}><rect x="6.5" y="6.5" width="11" height="11" rx="2" fill="currentColor" /></svg>;
