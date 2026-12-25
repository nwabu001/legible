import { defineSchema, defineTable } from "convex/server";
import { v } from "convex/values";

export const checkStatus = v.union(v.literal("pass"), v.literal("warn"), v.literal("fail"), v.literal("skip"));
export const stepStatus = v.union(
  v.literal("pending"),
  v.literal("running"),
  v.literal("done"),
  v.literal("skipped"),
  v.literal("failed"),
);

export const check = v.object({
  id: v.string(),
  category: v.string(),
  title: v.string(),
  status: checkStatus,
  score: v.number(),
  weight: v.number(),
  summary: v.string(),
  fix: v.optional(v.string()),
  evidence: v.optional(v.array(v.string())),
});

export const step = v.object({
  key: v.string(),
  label: v.string(),
  status: stepStatus,
  detail: v.optional(v.string()),
});

/** What the live Anchor Browser agent did, kept so the report can show it after the run. */
export const agentRun = v.object({
  status: v.union(v.literal("success"), v.literal("partial"), v.literal("blocked"), v.literal("failed"), v.literal("unavailable")),
  found: v.boolean(),
  verified: v.optional(v.boolean()),
  url: v.optional(v.string()),
  summary: v.optional(v.string()),
  steps: v.optional(v.number()),
  durationMs: v.optional(v.number()),
  error: v.optional(v.string()),
});

export default defineSchema({
  audits: defineTable({
    url: v.string(),
    domain: v.string(),
    status: v.union(v.literal("queued"), v.literal("running"), v.literal("complete"), v.literal("failed")),
    source: v.union(v.literal("web"), v.literal("watch"), v.literal("api")),
    steps: v.array(step),
    engines: v.object({ firecrawl: v.boolean(), anchor: v.boolean() }),
    score: v.optional(v.number()),
    grade: v.optional(v.string()),
    title: v.optional(v.string()),
    description: v.optional(v.string()),
    categories: v.optional(
      v.array(v.object({ key: v.string(), label: v.string(), score: v.union(v.number(), v.null()), checks: v.number() })),
    ),
    checks: v.optional(v.array(check)),
    stats: v.optional(
      v.object({
        htmlBytes: v.number(),
        htmlTokens: v.number(),
        markdownTokens: v.union(v.number(), v.null()),
        rawWords: v.number(),
        renderedWords: v.union(v.number(), v.null()),
        pagesDiscovered: v.number(),
        jsonLdTypes: v.array(v.string()),
        aiBots: v.array(
          v.object({ token: v.string(), owner: v.string(), kind: v.string(), allowed: v.boolean(), named: v.boolean() }),
        ),
        responseMs: v.union(v.number(), v.null()),
      }),
    ),
    rawTextPreview: v.optional(v.string()),
    markdownPreview: v.optional(v.union(v.string(), v.null())),
    llmsTxt: v.optional(v.string()),
    agentLiveViewUrl: v.optional(v.string()),
    agentRun: v.optional(agentRun),
    error: v.optional(v.string()),
    startedAt: v.optional(v.number()),
    completedAt: v.optional(v.number()),
  })
    .index("by_domain", ["domain"])
    .index("by_status", ["status"])
    .index("by_domain_status", ["domain", "status"]),

  /** One row per audited domain: the latest result, for the leaderboard and badges. */
  sites: defineTable({
    domain: v.string(),
    latestAuditId: v.id("audits"),
    score: v.number(),
    grade: v.string(),
    title: v.optional(v.string()),
    auditCount: v.number(),
    lastAuditedAt: v.number(),
    watched: v.boolean(),
    watchedAt: v.optional(v.number()),
  })
    .index("by_domain", ["domain"])
    .index("by_score", ["score"])
    .index("by_watched", ["watched"])
    .searchIndex("search_domain", { searchField: "domain" }),

  /** Running totals shown on the home page. A single document. */
  totals: defineTable({
    audits: v.number(),
    scoreSum: v.number(),
    llmsTxtMissing: v.number(),
    answerBotsBlocked: v.number(),
  }),
});
