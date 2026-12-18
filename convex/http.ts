import { httpRouter } from "convex/server";
import { ConvexError } from "convex/values";
import { api, internal } from "./_generated/api";
import { httpAction } from "./_generated/server";
import type { Id } from "./_generated/dataModel";
import { badgeSvg } from "./lib/badge";
import { normalizeSiteUrl } from "./lib/url";

const http = httpRouter();

const CORS = {
  "Access-Control-Allow-Origin": "*",
  "Access-Control-Allow-Methods": "GET, POST, OPTIONS",
  "Access-Control-Allow-Headers": "Content-Type",
};

function json(body: unknown, status = 200, extra: Record<string, string> = {}) {
  return new Response(JSON.stringify(body, null, 2), {
    status,
    headers: { "Content-Type": "application/json; charset=utf-8", ...CORS, ...extra },
  });
}

function appUrl(path: string): string | null {
  const base = process.env.PUBLIC_APP_URL;
  return base ? `${base.replace(/\/$/, "")}${path}` : null;
}

function domainParam(req: Request): string | null {
  const raw = new URL(req.url).searchParams.get("domain") ?? new URL(req.url).searchParams.get("url");
  if (!raw) return null;
  try {
    return normalizeSiteUrl(raw).domain;
  } catch {
    return null;
  }
}

/** GET /badge?domain=example.com → an SVG badge with the latest grade. */
http.route({
  path: "/badge",
  method: "GET",
  handler: httpAction(async (ctx, req) => {
    const domain = domainParam(req);
    const site = domain ? await ctx.runQuery(internal.engineData.siteByDomain, { domain }) : null;
    return new Response(badgeSvg({ grade: site?.grade ?? null, score: site?.score ?? null }), {
      headers: {
        "Content-Type": "image/svg+xml; charset=utf-8",
        "Cache-Control": "public, max-age=3600, s-maxage=3600",
        ...CORS,
      },
    });
  }),
});

/** GET /api/v1/score?domain=example.com → the latest score as JSON. */
http.route({
  path: "/api/v1/score",
  method: "GET",
  handler: httpAction(async (ctx, req) => {
    const domain = domainParam(req);
    if (!domain) return json({ error: "Pass ?domain=example.com" }, 400);
    const site = await ctx.runQuery(internal.engineData.siteByDomain, { domain });
    if (!site) return json({ domain, audited: false }, 404);
    return json({
      domain,
      audited: true,
      score: site.score,
      grade: site.grade,
      auditedAt: new Date(site.lastAuditedAt).toISOString(),
      report: appUrl(`/report/${site.latestAuditId}`),
    });
  }),
});

/** POST /api/v1/audits {"url": "example.com"} → starts an audit (for CI pipelines). */
http.route({
  path: "/api/v1/audits",
  method: "POST",
  handler: httpAction(async (ctx, req) => {
    let url = "";
    try {
      url = String(((await req.json()) as { url?: unknown }).url ?? "");
    } catch {
      return json({ error: 'Send JSON like {"url": "example.com"}' }, 400);
    }
    try {
      const forwarded = req.headers.get("x-forwarded-for")?.split(",")[0]?.trim() ?? "unknown";
      const { auditId, reused } = await ctx.runMutation(api.audits.start, { url, clientId: `api:${forwarded}` });
      return json({ auditId, reused, statusUrl: appUrlApi(req, auditId), report: appUrl(`/report/${auditId}`) }, 202);
    } catch (e) {
      if (e instanceof ConvexError) {
        const data = e.data as { code?: string; message?: string };
        return json({ error: data.message ?? "Rejected", code: data.code ?? null }, data.code === "rate_limited" ? 429 : 400);
      }
      throw e;
    }
  }),
});

function appUrlApi(req: Request, id: string) {
  return `${new URL(req.url).origin}/api/v1/audits/status?id=${id}`;
}

/** GET /api/v1/audits/status?id=… → progress and, when finished, the score. */
http.route({
  path: "/api/v1/audits/status",
  method: "GET",
  handler: httpAction(async (ctx, req) => {
    const id = new URL(req.url).searchParams.get("id");
    if (!id) return json({ error: "Pass ?id=" }, 400);
    let audit;
    try {
      audit = await ctx.runQuery(api.audits.get, { auditId: id as Id<"audits"> });
    } catch {
      return json({ error: "Unknown audit id" }, 404);
    }
    if (!audit) return json({ error: "Unknown audit id" }, 404);
    return json({
      id,
      domain: audit.domain,
      status: audit.status,
      score: audit.score ?? null,
      grade: audit.grade ?? null,
      categories: audit.categories ?? null,
      failing: (audit.checks ?? []).filter((c) => c.status === "fail").map((c) => ({ id: c.id, title: c.title, fix: c.fix ?? null })),
      error: audit.error ?? null,
      report: appUrl(`/report/${id}`),
    });
  }),
});

for (const path of ["/api/v1/score", "/api/v1/audits", "/api/v1/audits/status", "/badge"]) {
  http.route({ path, method: "OPTIONS", handler: httpAction(async () => new Response(null, { status: 204, headers: CORS })) });
}

export default http;
