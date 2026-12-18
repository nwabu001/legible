import { ConvexError, v } from "convex/values";
import { internal } from "./_generated/api";
import { internalMutation, mutation, query } from "./_generated/server";
import { createAudit, rateLimiter } from "./audits";

/** Highest-scoring sites, for the public leaderboard. */
export const leaderboard = query({
  args: { limit: v.optional(v.number()) },
  handler: async (ctx, { limit }) => {
    const rows = await ctx.db.query("sites").withIndex("by_score").order("desc").take(Math.min(limit ?? 50, 100));
    return rows.map((s) => ({
      domain: s.domain,
      score: s.score,
      grade: s.grade,
      title: s.title ?? null,
      auditId: s.latestAuditId,
      lastAuditedAt: s.lastAuditedAt,
      watched: s.watched,
    }));
  },
});

export const search = query({
  args: { q: v.string() },
  handler: async (ctx, { q }) => {
    const term = q.trim().toLowerCase();
    if (!term) return [];
    const rows = await ctx.db
      .query("sites")
      .withSearchIndex("search_domain", (s) => s.search("domain", term))
      .take(10);
    return rows.map((s) => ({
      domain: s.domain,
      score: s.score,
      grade: s.grade,
      title: s.title ?? null,
      auditId: s.latestAuditId,
      lastAuditedAt: s.lastAuditedAt,
      watched: s.watched,
    }));
  },
});

export const totals = query({
  args: {},
  handler: async (ctx) => {
    const t = await ctx.db.query("totals").first();
    if (!t || t.audits === 0) return { audits: 0, averageScore: null, llmsTxtMissingPct: null, answerBotsBlockedPct: null };
    return {
      audits: t.audits,
      averageScore: Math.round(t.scoreSum / t.audits),
      llmsTxtMissingPct: Math.round((t.llmsTxtMissing / t.audits) * 100),
      answerBotsBlockedPct: Math.round((t.answerBotsBlocked / t.audits) * 100),
    };
  },
});

const MAX_WATCHED = 500;

/** Turn weekly re-audits on or off for a domain that has been audited before. */
export const setWatch = mutation({
  args: { domain: v.string(), watched: v.boolean(), clientId: v.string() },
  handler: async (ctx, { domain, watched, clientId }) => {
    const status = await rateLimiter.limit(ctx, "clientAudits", { key: `watch:${clientId.slice(0, 64)}` });
    if (!status.ok) throw new ConvexError({ code: "rate_limited", message: "Too many changes. Try again shortly." });
    const site = await ctx.db.query("sites").withIndex("by_domain", (q) => q.eq("domain", domain)).unique();
    if (!site) throw new ConvexError({ code: "not_found", message: "Audit this site first." });
    if (watched && !site.watched) {
      const count = (await ctx.db.query("sites").withIndex("by_watched", (q) => q.eq("watched", true)).take(MAX_WATCHED)).length;
      if (count >= MAX_WATCHED) throw new ConvexError({ code: "full", message: "Weekly monitoring is full right now." });
    }
    await ctx.db.patch(site._id, { watched, watchedAt: watched ? Date.now() : undefined });
    return watched;
  },
});

/**
 * Cron: re-audit every watched site, spread over an hour so partner APIs see
 * a steady trickle instead of a spike.
 */
export const reauditWatched = internalMutation({
  args: {},
  handler: async (ctx) => {
    const watched = await ctx.db.query("sites").withIndex("by_watched", (q) => q.eq("watched", true)).take(MAX_WATCHED);
    const spacing = watched.length ? Math.floor((60 * 60 * 1000) / watched.length) : 0;
    for (let i = 0; i < watched.length; i++) {
      await ctx.scheduler.runAfter(i * spacing, internal.sites.reauditOne, { domain: watched[i].domain });
    }
    return watched.length;
  },
});

export const reauditOne = internalMutation({
  args: { domain: v.string() },
  handler: async (ctx, { domain }) => {
    const site = await ctx.db.query("sites").withIndex("by_domain", (q) => q.eq("domain", domain)).unique();
    if (!site || !site.watched) return null;
    const latest = await ctx.db.get(site.latestAuditId);
    return await createAudit(ctx, { url: latest?.url ?? `https://${domain}/`, domain, source: "watch" });
  },
});
