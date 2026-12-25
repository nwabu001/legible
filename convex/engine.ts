"use node";
/**
 * The audit runner. One action per audit: it fetches what an AI agent would
 * fetch, asks Firecrawl and Anchor Browser for the rendered and live views
 * when they're configured, and writes progress to Convex as it goes so the
 * report page updates in real time.
 */
import { promises as dns } from "node:dns";
import { v } from "convex/values";
import Firecrawl from "@mendable/firecrawl-js";
import * as Sentry from "@sentry/node";
import { internal } from "./_generated/api";
import { internalAction, type ActionCtx } from "./_generated/server";
import type { Id } from "./_generated/dataModel";
import { scoreAudit, type AgentRun, type Fetched } from "./lib/audit";
import type { PageLink } from "./lib/llms";
import { isPrivateAddress } from "./lib/url";
import { readAgentResult, verifyClaim, type OpenPage } from "./lib/agent";

const USER_AGENT = "LegibleBot/1.0 (+https://github.com/nwabu001/legible; AI-readiness audit)";
const MAX_BYTES = 3 * 1024 * 1024;
const ANCHOR_API = "https://api.anchorbrowser.io/v1";

let sentryReady = false;
function sentry() {
  if (!sentryReady && process.env.SENTRY_DSN) {
    Sentry.init({ dsn: process.env.SENTRY_DSN, tracesSampleRate: 0.1, environment: process.env.SENTRY_ENVIRONMENT ?? "production" });
    sentryReady = true;
  }
  return sentryReady;
}

async function assertPublicHost(host: string) {
  if (isPrivateAddress(host)) throw new Error("Only public websites can be audited.");
  const addrs = await dns.lookup(host, { all: true }).catch(() => {
    throw new Error(`The address ${host} doesn't resolve.`);
  });
  if (addrs.some((a) => isPrivateAddress(a.address))) throw new Error("Only public websites can be audited.");
}

async function readCapped(res: Response): Promise<string> {
  if (!res.body) return "";
  const reader = res.body.getReader();
  const chunks: Uint8Array[] = [];
  let total = 0;
  while (true) {
    const { done, value } = await reader.read();
    if (done) break;
    total += value.byteLength;
    chunks.push(value);
    if (total >= MAX_BYTES) {
      await reader.cancel();
      break;
    }
  }
  return new TextDecoder("utf-8", { fatal: false }).decode(Buffer.concat(chunks));
}

/** GET a public URL, following up to five redirects and re-checking every hop. */
async function fetchPublic(url: string, opts: { accept?: string; timeoutMs?: number } = {}): Promise<{ res: Fetched; finalUrl: string }> {
  let current = url;
  const started = Date.now();
  for (let hop = 0; hop < 6; hop++) {
    const u = new URL(current);
    if (u.protocol !== "https:" && u.protocol !== "http:") break;
    await assertPublicHost(u.hostname);
    const ctrl = new AbortController();
    const timer = setTimeout(() => ctrl.abort(), opts.timeoutMs ?? 15000);
    try {
      const res = await fetch(current, {
        redirect: "manual",
        signal: ctrl.signal,
        headers: {
          "User-Agent": USER_AGENT,
          Accept: opts.accept ?? "text/html,application/xhtml+xml;q=0.9,*/*;q=0.8",
          "Accept-Language": "en",
        },
      });
      if (res.status >= 300 && res.status < 400 && res.headers.get("location")) {
        current = new URL(res.headers.get("location")!, current).toString();
        continue;
      }
      const body = await readCapped(res);
      return {
        res: { status: res.status, contentType: res.headers.get("content-type") ?? "", body, ms: Date.now() - started },
        finalUrl: current,
      };
    } finally {
      clearTimeout(timer);
    }
  }
  return { res: null, finalUrl: current };
}

async function tryFetch(url: string, accept?: string): Promise<Fetched> {
  try {
    return (await fetchPublic(url, { accept, timeoutMs: 10000 })).res;
  } catch {
    return null;
  }
}

// ------------------------------------------------------------------ Firecrawl

function firecrawl(): Firecrawl | null {
  const apiKey = process.env.FIRECRAWL_API_KEY;
  return apiKey ? new Firecrawl({ apiKey }) : null;
}

async function renderWithFirecrawl(fc: Firecrawl, url: string) {
  const doc = await fc.scrape(url, { formats: ["markdown"], onlyMainContent: false, timeout: 45000 });
  return {
    markdown: doc.markdown ?? "",
    title: doc.metadata?.title,
    description: doc.metadata?.description,
  };
}

async function mapWithFirecrawl(fc: Firecrawl, url: string): Promise<PageLink[]> {
  const res = await fc.map(url, { limit: 200, sitemap: "include", ignoreQueryParameters: true, timeout: 45000 });
  return (res.links ?? []).map((l) => ({ url: l.url, title: l.title, description: l.description }));
}

// ------------------------------------------------------------- Anchor Browser

const AGENT_PROMPT =
  "You are checking whether an AI agent can use this website on behalf of a person. " +
  "Starting from the homepage, find the page where a visitor can see pricing. If the site has no pricing, " +
  "find the page with contact details or the clearest way to get started. Only navigate and read: do not sign in, " +
  "do not fill in or submit any form, do not accept cookies beyond what is needed to read, and do not buy anything. " +
  "If a security check, CAPTCHA or 'verify you are human' page appears, do not try to get past it: stop and report blocked. " +
  "Only report a page you have opened and can see, and stay on it when you finish. Never guess an address. " +
  "Report whether you found it, the URL of that page, how many steps it took, and one sentence on what the site offers.";

const AGENT_SCHEMA = {
  type: "object",
  properties: {
    found: { type: "boolean", description: "Whether the pricing, contact or getting-started page was found" },
    blocked: { type: "boolean", description: "Whether a security check or CAPTCHA stopped you" },
    url: { type: "string", description: "URL of the page that was found and is open now" },
    steps: { type: "number", description: "How many navigation steps it took" },
    summary: { type: "string", description: "One sentence on what the site offers" },
  },
  required: ["found", "summary"],
};

async function anchor(path: string, init: RequestInit & { timeoutMs?: number } = {}) {
  const ctrl = new AbortController();
  const timer = setTimeout(() => ctrl.abort(), init.timeoutMs ?? 30000);
  try {
    const res = await fetch(`${ANCHOR_API}${path}`, {
      ...init,
      signal: ctrl.signal,
      headers: {
        "anchor-api-key": process.env.ANCHORBROWSER_API_KEY!,
        "Content-Type": "application/json",
        ...(init.headers ?? {}),
      },
    });
    const text = await res.text();
    let json: unknown = null;
    try {
      json = text ? JSON.parse(text) : null;
    } catch {
      json = { raw: text };
    }
    if (!res.ok) throw new Error(`Anchor Browser ${res.status}: ${text.slice(0, 200)}`);
    return json as Record<string, any>;
  } finally {
    clearTimeout(timer);
  }
}

/**
 * True when the failure is Anchor Browser's side (no credits, auth, rate limit,
 * outage or our own timeout), not the audited site's. Those runs are skipped
 * rather than scored, so a service problem never costs a site points.
 */
function anchorUnavailable(e: unknown): boolean {
  if (e instanceof Error && e.name === "AbortError") return true;
  const code = Number(/^Anchor Browser (\d{3})/.exec(e instanceof Error ? e.message : "")?.[1]);
  return [401, 402, 403, 409, 429].includes(code) || code >= 500;
}

/** Start a browser session, waiting out Anchor Browser's limit on how fast sessions can be created. */
async function createSession() {
  for (let attempt = 0; ; attempt++) {
    try {
      return await anchor("/sessions", { method: "POST", body: JSON.stringify({}) });
    } catch (e) {
      const limited = e instanceof Error && e.message.startsWith("Anchor Browser 429");
      if (!limited || attempt === 4) throw e;
      await new Promise((r) => setTimeout(r, 6000 + 4000 * attempt + Math.random() * 3000));
    }
  }
}

/** The pages open in a session right now, or null when Anchor Browser can't say. */
async function openPages(sessionId: string): Promise<OpenPage[] | null> {
  try {
    const res = await anchor(`/sessions/${encodeURIComponent(sessionId)}/pages`);
    const items: unknown = res?.data?.items;
    if (!Array.isArray(items)) return null;
    return items.map((p) => ({ url: String(p?.url ?? ""), title: String(p?.title ?? "") }));
  } catch {
    return null;
  }
}

async function runAnchorAgent(ctx: ActionCtx, auditId: Id<"audits">, url: string): Promise<AgentRun> {
  let started = Date.now();
  let sessionId: string | undefined;
  try {
    const session = await createSession();
    started = Date.now();
    sessionId = session?.data?.id;
    const live = session?.data?.live_view_url;
    if (typeof live === "string" && live.startsWith("https://")) {
      await ctx.runMutation(internal.audits.setLiveView, { auditId, url: live });
    }
    const q = sessionId ? `?sessionId=${encodeURIComponent(sessionId)}` : "";
    const res = await anchor(`/tools/perform-web-task${q}`, {
      method: "POST",
      timeoutMs: 180000,
      body: JSON.stringify({ url, prompt: AGENT_PROMPT, output_schema: AGENT_SCHEMA, max_steps: 20 }),
    });
    const durationMs = Date.now() - started;
    const { blocked: _blocked, ...claim } = readAgentResult(res);
    const verdict = verifyClaim({ ...claim, blocked: _blocked }, sessionId ? await openPages(sessionId) : null);
    if (verdict === "unknown") {
      return { status: "unavailable", found: false, error: "the agent's browser couldn't be read to confirm its answer", durationMs };
    }
    if (verdict === "confirmed") return { status: "success", ...claim, verified: true, durationMs };
    if (verdict === "blocked") return { status: "blocked", found: false, verified: true, durationMs };
    return {
      status: "partial",
      found: false,
      verified: true,
      durationMs,
      summary: verdict === "unconfirmed" ? "The agent named a page, but its browser wasn't on it, so Legible doesn't count it." : claim.summary,
    };
  } catch (e) {
    const error = e instanceof Error ? e.message : String(e);
    return { status: anchorUnavailable(e) ? "unavailable" : "failed", found: false, error, durationMs: Date.now() - started };
  } finally {
    if (sessionId) await anchor(`/sessions/${encodeURIComponent(sessionId)}`, { method: "DELETE" }).catch(() => undefined);
  }
}

// ---------------------------------------------------------------------- run

export const run = internalAction({
  args: { auditId: v.id("audits") },
  handler: async (ctx, { auditId }) => {
    const audit = await ctx.runQuery(internal.engineData.load, { auditId });
    if (!audit) return;
    const proceed = await ctx.runMutation(internal.audits.markRunning, { auditId });
    if (!proceed) return;
    const step = (key: string, status: "running" | "done" | "skipped" | "failed", detail?: string) =>
      ctx.runMutation(internal.audits.setStep, { auditId, key, status, detail });

    try {
      // 1. The homepage, exactly as an agent without a browser gets it.
      await step("fetch", "running");
      const { res: homepage, finalUrl } = await fetchPublic(audit.url);
      await step("fetch", homepage ? "done" : "failed", homepage ? `HTTP ${homepage.status} in ${homepage.ms} ms` : "No response");
      const origin = new URL(finalUrl).origin;

      // 2. Site-level policy files, in parallel.
      await step("policy", "running");
      const robots = await tryFetch(`${origin}/robots.txt`, "text/plain");
      const sitemapFromRobots = robots?.body.match(/^\s*sitemap:\s*(\S+)/im)?.[1];
      const [llms, llmsFull, sitemap, markdown] = await Promise.all([
        tryFetch(`${origin}/llms.txt`, "text/plain,text/markdown"),
        tryFetch(`${origin}/llms-full.txt`, "text/plain,text/markdown"),
        tryFetch(sitemapFromRobots && /^https?:\/\//.test(sitemapFromRobots) ? sitemapFromRobots : `${origin}/sitemap.xml`, "application/xml,text/xml"),
        tryFetch(finalUrl, "text/markdown, text/plain;q=0.9"),
      ]);
      await step("policy", "done", [`robots.txt ${robots?.status ?? "—"}`, `llms.txt ${llms?.status ?? "—"}`, `sitemap ${sitemap?.status ?? "—"}`].join(" · "));

      // 3. Partner views, in parallel: Firecrawl render + map, Anchor Browser agent.
      const fc = firecrawl();
      const renderP = fc
        ? (async () => {
            await step("render", "running");
            try {
              const r = await renderWithFirecrawl(fc, finalUrl);
              await step("render", "done", `${r.markdown.length.toLocaleString("en-US")} characters of Markdown`);
              return r;
            } catch (e) {
              await step("render", "failed", e instanceof Error ? e.message.slice(0, 120) : "Render failed");
              return null;
            }
          })()
        : Promise.resolve(null);
      const mapP = fc
        ? (async () => {
            await step("map", "running");
            try {
              const m = await mapWithFirecrawl(fc, finalUrl);
              await step("map", "done", `${m.length} pages found`);
              return m;
            } catch (e) {
              await step("map", "failed", e instanceof Error ? e.message.slice(0, 120) : "Map failed");
              return null;
            }
          })()
        : Promise.resolve(null);
      const agentP = process.env.ANCHORBROWSER_API_KEY && homepage
        ? (async () => {
            await step("agent", "running");
            const a = await runAnchorAgent(ctx, auditId, finalUrl);
            await step("agent", a?.status === "unavailable" ? "skipped" : a?.status === "failed" ? "failed" : "done",
              a?.status === "unavailable" ? "Anchor Browser was unavailable, so this check was skipped"
                : a?.status === "blocked" ? "Stopped by a security check"
                : a?.status === "failed" ? "The agent couldn't finish" : a?.found ? "Found what a visitor needs" : "Couldn't find it");
            return a;
          })()
        : Promise.resolve(undefined);

      const [rendered, map, agent] = await Promise.all([renderP, mapP, agentP]);

      // 4. Score.
      await step("score", "running");
      if (!homepage) throw new Error("The homepage didn't respond. Check the address and try again.");
      const result = scoreAudit({ url: finalUrl, homepage, robots, llms, llmsFull, sitemap, markdown, rendered, map, agent });
      await ctx.runMutation(internal.audits.complete, { auditId, result: { ...result, agentRun: agent ?? undefined } });
    } catch (e) {
      if (sentry()) {
        Sentry.captureException(e, { tags: { auditId, domain: audit.domain } });
        await Sentry.flush(2000);
      }
      await ctx.runMutation(internal.audits.fail, {
        auditId,
        error: e instanceof Error ? e.message.slice(0, 300) : "The audit failed.",
      });
    }
  },
});
