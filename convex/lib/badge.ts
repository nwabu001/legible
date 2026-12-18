/** SVG badges sites can embed: "AI-ready | A 92". */

const GRADE_COLOR: Record<string, string> = {
  A: "#10B981",
  B: "#22C55E",
  C: "#EAB308",
  D: "#F97316",
  F: "#EF4444",
};

function esc(s: string): string {
  return s.replace(/[&<>"']/g, (c) => ({ "&": "&amp;", "<": "&lt;", ">": "&gt;", '"': "&quot;", "'": "&#39;" })[c]!);
}

/** Approximate text width for 11px Verdana-like fonts. */
function textWidth(s: string): number {
  return Math.round(s.length * 6.6 + 10);
}

export function badgeSvg(opts: { label?: string; grade?: string | null; score?: number | null }): string {
  const label = opts.label ?? "AI-ready";
  const value = opts.grade && typeof opts.score === "number" ? `${opts.grade} · ${opts.score}` : "not audited";
  const color = (opts.grade && GRADE_COLOR[opts.grade]) || "#64748B";
  const lw = textWidth(label) + 18;
  const vw = textWidth(value);
  const w = lw + vw;
  return `<svg xmlns="http://www.w3.org/2000/svg" width="${w}" height="22" role="img" aria-label="${esc(label)}: ${esc(value)}">
<title>${esc(label)}: ${esc(value)} (Legible)</title>
<linearGradient id="s" x2="0" y2="100%"><stop offset="0" stop-color="#fff" stop-opacity=".08"/><stop offset="1" stop-opacity=".08"/></linearGradient>
<clipPath id="r"><rect width="${w}" height="22" rx="5"/></clipPath>
<g clip-path="url(#r)"><rect width="${lw}" height="22" fill="#0B1020"/><rect x="${lw}" width="${vw}" height="22" fill="${color}"/><rect width="${w}" height="22" fill="url(#s)"/></g>
<g transform="translate(6 5)"><rect width="12" height="12" rx="3" fill="#F4F1EA"/><rect x="3" y="2.5" width="2" height="7" rx="1" fill="#0B1020"/><rect x="3" y="7.5" width="6" height="2" rx="1" fill="#0B1020"/><circle cx="9" cy="3.5" r="1.3" fill="#4D7CFE"/></g>
<g fill="#fff" text-anchor="middle" font-family="Verdana,Geneva,DejaVu Sans,sans-serif" font-size="11">
<text x="${(lw + 14) / 2}" y="15">${esc(label)}</text><text x="${lw + vw / 2}" y="15" font-weight="bold">${esc(value)}</text></g>
</svg>`;
}
