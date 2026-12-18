import { useEffect, useState, type ReactNode } from "react";

/** The Legible mark: an L for the page, three lines of text being read, and the agent's cursor. */
export function LogoMark({ size = 30 }: { size?: number }) {
  return (
    <svg width={size} height={size} viewBox="0 0 64 64" aria-hidden="true">
      <defs>
        <linearGradient id="lg-bg" x1="0" y1="0" x2="1" y2="1">
          <stop offset="0" stopColor="#1B2547" />
          <stop offset="1" stopColor="#0B1020" />
        </linearGradient>
        <linearGradient id="lg-dot" x1="0" y1="0" x2="1" y2="1">
          <stop offset="0" stopColor="#3DD6F5" />
          <stop offset="1" stopColor="#4D7CFE" />
        </linearGradient>
      </defs>
      <rect width="64" height="64" rx="16" fill="url(#lg-bg)" />
      <rect x="0.5" y="0.5" width="63" height="63" rx="15.5" fill="none" stroke="rgba(244,241,234,0.14)" />
      <rect x="16" y="14" width="7.5" height="36" rx="3.75" fill="#F4F1EA" />
      <rect x="16" y="42.5" width="30" height="7.5" rx="3.75" fill="#F4F1EA" />
      <rect x="29" y="17" width="17" height="4.5" rx="2.25" fill="#F4F1EA" opacity="0.9" />
      <rect x="29" y="25.5" width="12" height="4.5" rx="2.25" fill="#F4F1EA" opacity="0.58" />
      <rect x="29" y="34" width="7" height="4.5" rx="2.25" fill="#F4F1EA" opacity="0.32" />
      <circle cx="49" cy="19.25" r="4" fill="url(#lg-dot)" />
    </svg>
  );
}

export function Brand() {
  return (
    <span className="brand">
      <LogoMark />
      <span className="word">Legible</span>
    </span>
  );
}

export function GradePill({ grade }: { grade: string }) {
  return <span className={`grade-pill bg-${grade}`}>{grade}</span>;
}

const GRADE_COLORS: Record<string, string> = { A: "#10b981", B: "#22c55e", C: "#eab308", D: "#f97316", F: "#ef4444" };
export const gradeColor = (g: string) => GRADE_COLORS[g] ?? "#64748b";

export function ScoreDial({ score, grade, size = 200 }: { score: number; grade: string; size?: number }) {
  const [shown, setShown] = useState(0);
  useEffect(() => {
    const t = setTimeout(() => setShown(score), 60);
    return () => clearTimeout(t);
  }, [score]);
  const r = 88;
  const c = 2 * Math.PI * r;
  return (
    <div className="dial" style={{ width: size, height: size }} role="img" aria-label={`Score ${score} out of 100, grade ${grade}`}>
      <svg width={size} height={size} viewBox="0 0 200 200">
        <circle cx="100" cy="100" r={r} fill="none" stroke="rgba(255,255,255,0.06)" strokeWidth="10" />
        <circle
          cx="100" cy="100" r={r} fill="none" stroke={gradeColor(grade)} strokeWidth="10" strokeLinecap="round"
          strokeDasharray={c} strokeDashoffset={c * (1 - shown / 100)}
        />
      </svg>
      <div className="center">
        <div>
          <div className="score">{score}</div>
          <div className="of">
            Grade <span className={`grade grade-${grade}`}>{grade}</span>
          </div>
        </div>
      </div>
    </div>
  );
}

export function Bar({ value, color }: { value: number | null; color?: string }) {
  const v = value ?? 0;
  const col = color ?? (v >= 80 ? "var(--pass)" : v >= 55 ? "var(--warn)" : "var(--fail)");
  return (
    <div className="bar" aria-hidden="true">
      <span style={{ width: `${v}%`, background: col }} />
    </div>
  );
}

export function Sparkline({ points, width = 220, height = 48 }: { points: number[]; width?: number; height?: number }) {
  if (points.length < 2) return null;
  const max = 100;
  const step = width / (points.length - 1);
  const d = points.map((p, i) => `${i ? "L" : "M"}${(i * step).toFixed(1)},${(height - (p / max) * (height - 6) - 3).toFixed(1)}`).join(" ");
  const last = points[points.length - 1];
  return (
    <svg className="spark" width={width} height={height} viewBox={`0 0 ${width} ${height}`} aria-label={`Score trend, latest ${last}`}>
      <path d={`${d} L${width},${height} L0,${height} Z`} fill="rgba(77,124,254,0.12)" />
      <path d={d} fill="none" stroke="#4d7cfe" strokeWidth="2" strokeLinejoin="round" />
      <circle cx={width} cy={height - (last / max) * (height - 6) - 3} r="3" fill="#3dd6f5" />
    </svg>
  );
}

export function Favicon({ domain }: { domain: string }) {
  const [failed, setFailed] = useState(false);
  if (failed) return <span className="favicon" style={{ display: "inline-block" }} aria-hidden="true" />;
  return (
    <img
      className="favicon" alt="" loading="lazy" referrerPolicy="no-referrer"
      src={`https://icons.duckduckgo.com/ip3/${encodeURIComponent(domain)}.ico`}
      onError={() => setFailed(true)}
    />
  );
}

export function useToast(): [ReactNode, (msg: string) => void] {
  const [msg, setMsg] = useState<string | null>(null);
  useEffect(() => {
    if (!msg) return;
    const t = setTimeout(() => setMsg(null), 2200);
    return () => clearTimeout(t);
  }, [msg]);
  return [msg ? <div className="toast" role="status">{msg}</div> : null, setMsg];
}

export async function copyText(text: string): Promise<boolean> {
  try {
    await navigator.clipboard.writeText(text);
    return true;
  } catch {
    return false;
  }
}

export function timeAgo(ts: number): string {
  const s = Math.max(1, Math.round((Date.now() - ts) / 1000));
  if (s < 60) return "just now";
  const m = Math.round(s / 60);
  if (m < 60) return `${m} min ago`;
  const h = Math.round(m / 60);
  if (h < 24) return `${h} h ago`;
  const d = Math.round(h / 24);
  if (d < 30) return `${d} d ago`;
  return new Date(ts).toLocaleDateString(undefined, { day: "numeric", month: "short", year: "numeric" });
}

export const Icon = {
  shield: <svg width="18" height="18" viewBox="0 0 24 24" fill="none" stroke="currentColor" strokeWidth="1.8" strokeLinecap="round" strokeLinejoin="round"><path d="M12 3l8 3v6c0 4.5-3.4 8.3-8 9-4.6-.7-8-4.5-8-9V6l8-3z" /><path d="M9 12l2 2 4-4" /></svg>,
  compass: <svg width="18" height="18" viewBox="0 0 24 24" fill="none" stroke="currentColor" strokeWidth="1.8" strokeLinecap="round" strokeLinejoin="round"><circle cx="12" cy="12" r="9" /><path d="M15.5 8.5l-2 5-5 2 2-5 5-2z" /></svg>,
  eye: <svg width="18" height="18" viewBox="0 0 24 24" fill="none" stroke="currentColor" strokeWidth="1.8" strokeLinecap="round" strokeLinejoin="round"><path d="M2 12s3.6-7 10-7 10 7 10 7-3.6 7-10 7S2 12 2 12z" /><circle cx="12" cy="12" r="3" /></svg>,
  layers: <svg width="18" height="18" viewBox="0 0 24 24" fill="none" stroke="currentColor" strokeWidth="1.8" strokeLinecap="round" strokeLinejoin="round"><path d="M12 3l9 5-9 5-9-5 9-5z" /><path d="M3 13l9 5 9-5" /></svg>,
  cursor: <svg width="18" height="18" viewBox="0 0 24 24" fill="none" stroke="currentColor" strokeWidth="1.8" strokeLinecap="round" strokeLinejoin="round"><path d="M5 3l14 7-6 2-2 6-6-15z" /></svg>,
  check: <svg width="16" height="16" viewBox="0 0 24 24" fill="none" stroke="currentColor" strokeWidth="2.2" strokeLinecap="round" strokeLinejoin="round"><path d="M5 12l5 5L20 7" /></svg>,
  x: <svg width="16" height="16" viewBox="0 0 24 24" fill="none" stroke="currentColor" strokeWidth="2.2" strokeLinecap="round"><path d="M6 6l12 12M18 6L6 18" /></svg>,
  minus: <svg width="16" height="16" viewBox="0 0 24 24" fill="none" stroke="currentColor" strokeWidth="2.2" strokeLinecap="round"><path d="M6 12h12" /></svg>,
  arrow: <svg width="16" height="16" viewBox="0 0 24 24" fill="none" stroke="currentColor" strokeWidth="2" strokeLinecap="round" strokeLinejoin="round"><path d="M5 12h14M13 6l6 6-6 6" /></svg>,
  github: <svg width="16" height="16" viewBox="0 0 24 24" fill="currentColor" aria-hidden="true"><path d="M12 2a10 10 0 00-3.16 19.49c.5.09.68-.22.68-.48v-1.7c-2.78.6-3.37-1.34-3.37-1.34-.45-1.16-1.11-1.47-1.11-1.47-.91-.62.07-.6.07-.6 1 .07 1.53 1.03 1.53 1.03.9 1.52 2.34 1.08 2.91.83.09-.65.35-1.08.63-1.33-2.22-.25-4.55-1.11-4.55-4.94 0-1.09.39-1.98 1.03-2.68-.1-.25-.45-1.27.1-2.65 0 0 .84-.27 2.75 1.02a9.6 9.6 0 015 0c1.91-1.29 2.75-1.02 2.75-1.02.55 1.38.2 2.4.1 2.65.64.7 1.03 1.59 1.03 2.68 0 3.84-2.34 4.68-4.57 4.93.36.31.68.92.68 1.85v2.74c0 .27.18.58.69.48A10 10 0 0012 2z" /></svg>,
};
