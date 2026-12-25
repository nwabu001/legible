import { ConvexError, v } from "convex/values";
import { HOUR, MINUTE, RateLimiter } from "@convex-dev/rate-limiter";
import { components, internal } from "./_generated/api";
import { internalMutation, mutation, query, type MutationCtx } from "./_generated/server";
import type { Doc, Id } from "./_generated/dataModel";
import { InvalidUrlError, normalizeSiteUrl } from "./lib/url";
import { agentRun, check, step } from "./schema";

export const rateLimiter = new RateLimiter(components.rateLimiter, {
  /** Protects partner credits: audits across the whole deployment. */
  globalAudits: { kind: "token bucket", rate: 60, period: HOUR, capacity: 20 },
  /** Per browser session, keyed by a random id the client keeps in localStorage. */
  clientAudits: { kind: "token bucket", rate: 10, period: HOUR, capacity: 5 },
  /** Per domain, so one site can't be hammered. */
  domainAudits: { kind: "fixed window", rate: 3, period: 10 * MINUTE },
});

/** Reuse a finished audit of the same site for this long instead of running another. */
const FRESH_MS = 15 * MINUTE;

export const STEPS: { key: string; label: string }[] = [
  { key: "fetch", label: "Fetching the homepage as an agent would" },
  { key: "policy", label: "Reading robots.txt, llms.txt and the sitemap" },
  { key: "render", label: "Rendering the page with Firecrawl" },
  { key: "map", label: "Mapping the site with Firecrawl" },
  { key: "agent", label: "Sending a live Anchor Browser agent" },
  { key: "score", label: "Scoring and drafting your llms.txt" },
];

export async function createAudit(
  ctx: MutationCtx,
  args: { url: string; domain: string; source: Doc<"audits">["source"] },
): Promise<Id<"audits">> {
  const firecrawl = !!process.env.FIRECRAWL_API_KEY;
  const anchor = !!process.env.ANCHORBROWSER_API_KEY;
  const id = await ctx.db.insert("audits", {
    url: args.url,
    domain: args.domain,
    status: "queued",
    source: args.source,
    engines: { firecrawl, anchor },
    steps: STEPS.map((s) => ({
      ...s,
      status:
        (s.key === "render" || s.key === "map") && !firecrawl
          ? ("skipped" as const)
          : s.key === "agent" && !anchor
            ? ("skipped" as const)
            : ("pending" as const),
      detail:
        (s.key === "render" || s.key === "map") && !firecrawl
          ? "Firecrawl isn't configured"
          : s.key === "agent" && !anchor
            ? "Anchor Browser isn't configured"
            : undefined,
    })),
  });
  await ctx.scheduler.runAfter(0, internal.engine.run, { auditId: id });
  return id;
}

/** Start an audit of a public website, or return a fresh one that already exists. */
export const start = mutation({
  args: { url: v.string(), clientId: v.string(), force: v.optional(v.boolean()) },
  returns: v.object({ auditId: v.id("audits"), reused: v.boolean() }),
  handler: async (ctx, args) => {
    let target: { url: string; domain: string };
    try {
      target = normalizeSiteUrl(args.url);
    } catch (e) {
      if (e instanceof InvalidUrlError) throw new ConvexError({ code: "invalid_url", message: e.message });
      throw e;
    }

    const running = await ctx.db
      .query("audits")
      .withIndex("by_domain_status", (q) => q.eq("domain", target.domain).eq("status", "running"))
      .first();
    if (running) return { auditId: running._id, reused: true };

    if (!args.force) {
      const latest = await ctx.db
        .query("audits")
        .withIndex("by_domain_status", (q) => q.eq("domain", target.domain).eq("status", "complete"))
        .order("desc")
        .first();
      if (latest && latest.completedAt && Date.now() - latest.completedAt < FRESH_MS) {
        return { auditId: latest._id, reused: true };
      }
    }

    const clientKey = args.clientId.slice(0, 64) || "anonymous";
    for (const [name, key] of [
      ["clientAudits", clientKey],
      ["domainAudits", target.domain],
      ["globalAudits", undefined],
    ] as const) {
      const status = await rateLimiter.limit(ctx, name, key ? { key } : {});
      if (!status.ok) {
        const minutes = Math.max(1, Math.ceil(status.retryAfter / MINUTE));
        throw new ConvexError({
          code: "rate_limited",
          message:
            name === "domainAudits"
              ? `This site was audited a moment ago. Try again in ${minutes} min.`
              : `Legible is busy right now. Try again in ${minutes} min.`,
        });
      }
    }

    const auditId = await createAudit(ctx, { ...target, source: "web" });
    return { auditId, reused: false };
  },
});

export const get = query({
  args: { auditId: v.id("audits") },
  handler: async (ctx, { auditId }) => {
    const audit = await ctx.db.get(auditId);
    if (!audit) return null;
    const site = await ctx.db
      .query("sites")
      .withIndex("by_domain", (q) => q.eq("domain", audit.domain))
      .unique();
    return { ...audit, watched: site?.watched ?? false };
  },
});

/** The newest finished audit of a domain, plus one in flight if there is one, for the compare page. */
export const latestForDomain = query({
  args: { domain: v.string() },
  handler: async (ctx, { domain }) => {
    const newest = (status: Doc<"audits">["status"]) =>
      ctx.db
        .query("audits")
        .withIndex("by_domain_status", (q) => q.eq("domain", domain).eq("status", status))
        .order("desc")
        .first();
    const [done, running, queued] = await Promise.all([newest("complete"), newest("running"), newest("queued")]);
    const active = running ?? queued;
    return {
      done: done
        ? {
            id: done._id,
            score: done.score ?? 0,
            grade: done.grade ?? "F",
            at: done.completedAt ?? done._creationTime,
            categories: done.categories ?? [],
            checks: done.checks ?? [],
          }
        : null,
      active: active ? { id: active._id, step: active.steps.find((s) => s.status === "running")?.label ?? null } : null,
    };
  },
});

/** Score history for one domain, oldest first, for the trend chart. */
export const history = query({
  args: { domain: v.string() },
  handler: async (ctx, { domain }) => {
    const rows = await ctx.db
      .query("audits")
      .withIndex("by_domain_status", (q) => q.eq("domain", domain).eq("status", "complete"))
      .order("desc")
      .take(24);
    return rows.reverse().map((a) => ({ id: a._id, score: a.score ?? 0, grade: a.grade ?? "F", at: a.completedAt ?? a._creationTime }));
  },
});

/** The most recent finished audits, for the home page. */
export const recent = query({
  args: {},
  handler: async (ctx) => {
    const rows = await ctx.db
      .query("audits")
      .withIndex("by_status", (q) => q.eq("status", "complete"))
      .order("desc")
      .take(40);
    const seen = new Set<string>();
    const out = [];
    for (const a of rows) {
      if (seen.has(a.domain)) continue;
      seen.add(a.domain);
      out.push({ id: a._id, domain: a.domain, score: a.score ?? 0, grade: a.grade ?? "F", at: a.completedAt ?? a._creationTime });
      if (out.length === 8) break;
    }
    return out;
  },
});

// ------------------------------------------------------------------ engine API

export const markRunning = internalMutation({
  args: { auditId: v.id("audits") },
  handler: async (ctx, { auditId }) => {
    const audit = await ctx.db.get(auditId);
    if (!audit || audit.status !== "queued") return false;
    await ctx.db.patch(auditId, { status: "running", startedAt: Date.now() });
    return true;
  },
});

export const setStep = internalMutation({
  args: { auditId: v.id("audits"), key: v.string(), status: step.fields.status, detail: v.optional(v.string()) },
  handler: async (ctx, { auditId, key, status, detail }) => {
    const audit = await ctx.db.get(auditId);
    if (!audit) return;
    await ctx.db.patch(auditId, {
      steps: audit.steps.map((s) => (s.key === key ? { ...s, status, detail: detail ?? s.detail } : s)),
    });
  },
});

export const setLiveView = internalMutation({
  args: { auditId: v.id("audits"), url: v.string() },
  handler: async (ctx, { auditId, url }) => {
    await ctx.db.patch(auditId, { agentLiveViewUrl: url });
  },
});

export const complete = internalMutation({
  args: {
    auditId: v.id("audits"),
    result: v.object({
      score: v.number(),
      grade: v.string(),
      title: v.string(),
      description: v.string(),
      categories: v.array(
        v.object({ key: v.string(), label: v.string(), score: v.union(v.number(), v.null()), checks: v.number() }),
      ),
      checks: v.array(check),
      stats: v.any(),
      rawTextPreview: v.string(),
      markdownPreview: v.union(v.string(), v.null()),
      llmsTxt: v.string(),
      agentRun: v.optional(agentRun),
    }),
  },
  handler: async (ctx, { auditId, result }) => {
    const audit = await ctx.db.get(auditId);
    if (!audit) return;
    const now = Date.now();
    await ctx.db.patch(auditId, {
      ...result,
      status: "complete",
      completedAt: now,
      agentLiveViewUrl: undefined,
      steps: audit.steps.map((s) => (s.status === "pending" || s.status === "running" ? { ...s, status: "done" as const } : s)),
    });

    const site = await ctx.db.query("sites").withIndex("by_domain", (q) => q.eq("domain", audit.domain)).unique();
    if (site) {
      await ctx.db.patch(site._id, {
        latestAuditId: auditId,
        score: result.score,
        grade: result.grade,
        title: result.title || site.title,
        auditCount: site.auditCount + 1,
        lastAuditedAt: now,
      });
    } else {
      await ctx.db.insert("sites", {
        domain: audit.domain,
        latestAuditId: auditId,
        score: result.score,
        grade: result.grade,
        title: result.title || undefined,
        auditCount: 1,
        lastAuditedAt: now,
        watched: false,
      });
    }

    const totals = await ctx.db.query("totals").first();
    const missingLlms = result.checks.some((c) => c.id === "llms_txt" && c.status === "fail") ? 1 : 0;
    const blocked = result.checks.some((c) => c.id === "ai_answer_bots" && c.status !== "pass") ? 1 : 0;
    if (totals) {
      await ctx.db.patch(totals._id, {
        audits: totals.audits + 1,
        scoreSum: totals.scoreSum + result.score,
        llmsTxtMissing: totals.llmsTxtMissing + missingLlms,
        answerBotsBlocked: totals.answerBotsBlocked + blocked,
      });
    } else {
      await ctx.db.insert("totals", { audits: 1, scoreSum: result.score, llmsTxtMissing: missingLlms, answerBotsBlocked: blocked });
    }
  },
});

export const fail = internalMutation({
  args: { auditId: v.id("audits"), error: v.string() },
  handler: async (ctx, { auditId, error }) => {
    const audit = await ctx.db.get(auditId);
    if (!audit || audit.status === "complete") return;
    await ctx.db.patch(auditId, {
      status: "failed",
      error,
      completedAt: Date.now(),
      agentLiveViewUrl: undefined,
      steps: audit.steps.map((s) => (s.status === "running" || s.status === "pending" ? { ...s, status: "failed" as const } : s)),
    });
  },
});

/** Cron: fail audits that have been running too long (a crashed action). */
export const sweepStuck = internalMutation({
  args: {},
  handler: async (ctx) => {
    const cutoff = Date.now() - 10 * MINUTE;
    for (const status of ["running", "queued"] as const) {
      const rows = await ctx.db.query("audits").withIndex("by_status", (q) => q.eq("status", status)).take(100);
      for (const a of rows) {
        if ((a.startedAt ?? a._creationTime) < cutoff) {
          await ctx.db.patch(a._id, { status: "failed", error: "The audit timed out.", completedAt: Date.now() });
        }
      }
    }
  },
});
