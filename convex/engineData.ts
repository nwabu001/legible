import { v } from "convex/values";
import { internalQuery } from "./_generated/server";

/** Read an audit from inside the Node.js engine action. */
export const load = internalQuery({
  args: { auditId: v.id("audits") },
  handler: async (ctx, { auditId }) => ctx.db.get(auditId),
});

/** The latest result for a domain, for the badge and the public API. */
export const siteByDomain = internalQuery({
  args: { domain: v.string() },
  handler: async (ctx, { domain }) =>
    ctx.db.query("sites").withIndex("by_domain", (q) => q.eq("domain", domain)).unique(),
});
