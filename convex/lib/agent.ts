/** Helpers for reading Anchor Browser agent output. */

/** Find the agent's structured answer wherever the API nests it. */
export function readAgentResult(payload: unknown): { found: boolean; url?: string; summary?: string; steps?: number } {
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
    url: typeof o.url === "string" ? o.url : undefined,
    summary: typeof o.summary === "string" ? o.summary : undefined,
    steps: typeof o.steps === "number" ? o.steps : undefined,
  };
}
