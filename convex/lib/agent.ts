/** Helpers for reading Anchor Browser agent output, and for checking it. */

export type AgentClaim = { found: boolean; blocked?: boolean; url?: string; summary?: string; steps?: number };
export type OpenPage = { url: string; title: string };

/** Titles of bot-protection interstitials (Cloudflare, Akamai, DataDome, PerimeterX and friends). */
const CHALLENGE_TITLE =
  /just a moment|attention required|security (check|verification)|verify(ing)? (you are|you're|that you) (a )?human|are you (a )?(human|robot)|access (to this page has been )?denied|pardon our interruption|captcha|403 forbidden/i;

/** Host without www, plus path without a trailing slash: enough to say "the same page". */
function pageKey(url: string | undefined): string | null {
  try {
    const u = new URL(url ?? "");
    if (u.protocol !== "https:" && u.protocol !== "http:") return null;
    return u.hostname.toLowerCase().replace(/^www\./, "") + u.pathname.replace(/\/+$/, "").toLowerCase();
  } catch {
    return null;
  }
}

/**
 * Check the agent's answer against the pages its browser really has open.
 * An agent can guess "/pricing" without ever reaching it, so its word alone
 * never earns a pass:
 * - "confirmed": the page it named is open and isn't a security check.
 * - "blocked": a security check is on screen, or the agent said one stopped it.
 * - "unconfirmed": it claimed a page that isn't open.
 * - "not_found": it said it didn't find one.
 * - "unknown": the browser couldn't be read, so nothing can be said.
 */
export function verifyClaim(
  claim: AgentClaim,
  pages: OpenPage[] | null,
): "confirmed" | "blocked" | "unconfirmed" | "not_found" | "unknown" {
  const open = pages?.filter((p) => pageKey(p.url) !== null) ?? [];
  const named = claim.found ? open.find((p) => pageKey(p.url) === pageKey(claim.url)) : undefined;
  if (named && !CHALLENGE_TITLE.test(named.title)) return "confirmed";
  if (claim.blocked || open.some((p) => CHALLENGE_TITLE.test(p.title))) return "blocked";
  if (!claim.found) return "not_found";
  return open.length ? "unconfirmed" : "unknown";
}

/** Find the agent's structured answer wherever the API nests it. */
export function readAgentResult(payload: unknown): AgentClaim {
  let r: unknown = payload;
  for (let i = 0; i < 4 && r && typeof r === "object"; i++) {
    const o = r as Record<string, unknown>;
    if ("found" in o) break;
    r = o.result ?? o.data ?? o.output ?? r;
    if (typeof r === "string") {
      try {
        r = JSON.parse(r);
      } catch {
        return { found: false, summary: r as string };
      }
    }
    if (r === o) break;
  }
  const o = (r ?? {}) as Record<string, unknown>;
  return {
    found: o.found === true || o.found === "true",
    ...(o.blocked === true || o.blocked === "true" ? { blocked: true } : {}),
    url: typeof o.url === "string" ? o.url : undefined,
    summary: typeof o.summary === "string" ? o.summary : undefined,
    steps: typeof o.steps === "number" ? o.steps : undefined,
  };
}
