import { describe, expect, it } from "vitest";
import { parseHtml, wordCount, decodeEntities } from "../convex/lib/html";
import { isAllowed, parseRobots } from "../convex/lib/robots";
import { generateLlmsTxt, validateLlmsTxt } from "../convex/lib/llms";
import { gradeFor, scoreAudit, type AuditInputs } from "../convex/lib/audit";
import { normalizeSiteUrl, isPrivateAddress, InvalidUrlError } from "../convex/lib/url";
import { readAgentResult, verifyClaim } from "../convex/lib/agent";
import { badgeSvg } from "../convex/lib/badge";
import { compareChecks } from "../convex/lib/compare";

const words = (n: number) => Array.from({ length: n }, (_, i) => `word${i}`).join(" ");

const GOOD_HTML = `<!doctype html><html lang="en"><head>
<title>Acme | Invoicing for small teams</title>
<meta name="description" content="Acme sends invoices and chases late payments for you.">
<meta property="og:title" content="Acme"><meta property="og:description" content="Invoices"><meta property="og:image" content="https://acme.test/og.png">
<meta property="og:site_name" content="Acme">
<link rel="canonical" href="https://acme.test/">
<script type="application/ld+json">{"@context":"https://schema.org","@graph":[{"@type":"Organization","name":"Acme"},{"@type":"WebSite"}]}</script>
<style>body{color:red}</style>
</head><body>
<header><nav><a href="/pricing">Pricing</a> <a href="/docs/start">Getting started guide</a> <a href="/about">About Acme</a></nav></header>
<main><h1>Invoicing that chases itself</h1><p>${words(300)}</p><h2>Features</h2><p>${words(50)}</p>
<img src="/a.png" alt="Dashboard"><form><label for="e">Email</label><input id="e" type="email"><button>Start free trial</button></form></main>
<footer><a href="/contact">Contact sales</a></footer>
<script>window.x = "<p>not text</p>";</script>
</body></html>`;

const SHELL_HTML = `<!doctype html><html><head><title>App</title></head><body><div id="root"></div><script src="/main.js"></script></body></html>`;

const ok = (body: string, contentType = "text/html") => ({ status: 200, contentType, body, ms: 120 });
const missing = { status: 404, contentType: "text/html", body: "<html>Not found</html>" };

function inputs(over: Partial<AuditInputs> = {}): AuditInputs {
  return {
    url: "https://acme.test/",
    homepage: ok(GOOD_HTML),
    robots: ok("User-agent: *\nAllow: /\nUser-agent: GPTBot\nDisallow: /\nSitemap: https://acme.test/sitemap.xml\n", "text/plain"),
    llms: ok("# Acme\n\n> Invoicing for small teams.\n\n## Docs\n\n- [Start](https://acme.test/docs/start): setup\n", "text/plain"),
    llmsFull: ok("# Acme full", "text/plain"),
    sitemap: ok('<?xml version="1.0"?><urlset><url><loc>https://acme.test/</loc></url></urlset>', "application/xml"),
    markdown: ok("# Acme", "text/markdown"),
    ...over,
  };
}

describe("html reader", () => {
  it("extracts visible text, title, lang and JSON-LD while skipping scripts and styles", () => {
    const p = parseHtml(GOOD_HTML);
    expect(p.title).toBe("Acme | Invoicing for small teams");
    expect(p.htmlLang).toBe("en");
    expect(p.jsonLd).toHaveLength(1);
    expect(p.text).toContain("Invoicing that chases itself");
    expect(p.text).not.toContain("not text");
    expect(p.text).not.toContain("color:red");
    expect(p.tags.find((t) => t.name === "h1")?.text).toBe("Invoicing that chases itself");
  });
  it("decodes entities and counts words", () => {
    expect(decodeEntities("Tom &amp; Jerry &#8217; &#x2014;")).toBe("Tom & Jerry ’ —");
    expect(wordCount("Hello, world — it's 2027!")).toBe(4);
  });
  it("never throws on broken markup", () => {
    expect(() => parseHtml("<div><p>unclosed <a href='x'>link<script>var a=1")).not.toThrow();
  });
});

describe("robots.txt", () => {
  const r = parseRobots(
    "User-agent: *\nDisallow: /private\nAllow: /private/ok$\n\nUser-agent: GPTBot\nUser-agent: CCBot\nDisallow: /\n\nUser-agent: PerplexityBot\nDisallow:\n",
  );
  it("applies the most specific group and the longest rule", () => {
    expect(isAllowed(r, "GPTBot")).toBe(false);
    expect(isAllowed(r, "CCBot")).toBe(false);
    expect(isAllowed(r, "ClaudeBot")).toBe(true);
    expect(isAllowed(r, "ClaudeBot", "/private/x")).toBe(false);
    expect(isAllowed(r, "ClaudeBot", "/private/ok")).toBe(true);
    expect(isAllowed(r, "PerplexityBot", "/private/x")).toBe(true);
  });
  it("collects sitemaps", () => {
    expect(parseRobots("Sitemap: https://a.test/s.xml").sitemaps).toEqual(["https://a.test/s.xml"]);
  });
});

describe("llms.txt", () => {
  it("validates the llmstxt.org shape", () => {
    expect(validateLlmsTxt("# A\n\n> B\n\n## Docs\n- [X](https://a.test/x): y").valid).toBe(true);
    const bad = validateLlmsTxt("<html><body>nope</body></html>");
    expect(bad.valid).toBe(false);
    expect(bad.problems.length).toBeGreaterThan(0);
  });
  it("drafts a grouped, same-origin llms.txt", () => {
    const txt = generateLlmsTxt({
      origin: "https://acme.test",
      name: "Acme",
      summary: "Invoicing for small teams.",
      pages: [
        { url: "https://acme.test/pricing", title: "Pricing" },
        { url: "https://acme.test/docs/start", title: "Getting started" },
        { url: "https://other.test/x", title: "Elsewhere" },
        { url: "https://acme.test/logo.png" },
        { url: "https://acme.test/pricing#plans", title: "Dup" },
      ],
    });
    expect(txt.startsWith("# Acme\n")).toBe(true);
    expect(txt).toContain("> Invoicing for small teams.");
    expect(txt).toContain("## Product");
    expect(txt).toContain("- [Getting started](https://acme.test/docs/start)");
    expect(txt).not.toContain("other.test");
    expect(txt).not.toContain("logo.png");
    expect(txt.match(/acme\.test\/pricing/g)).toHaveLength(1);
    expect(validateLlmsTxt(txt).valid).toBe(true);
  });
});

describe("scoring", () => {
  it("scores a well-built site highly without partner engines", () => {
    const r = scoreAudit(inputs());
    expect(r.score).toBeGreaterThanOrEqual(85);
    expect(["A", "B"]).toContain(r.grade);
    expect(r.checks.find((c) => c.id === "agent_task")?.status).toBe("skip");
    expect(r.checks.find((c) => c.id === "ai_answer_bots")?.status).toBe("pass");
    // Blocking a training crawler is a choice, not a failure.
    expect(r.checks.find((c) => c.id === "ai_training_policy")?.status).toBe("pass");
    expect(r.stats.jsonLdTypes).toEqual(["Organization", "WebSite"]);
    expect(r.llmsTxt).toContain("# Acme");
  });

  it("fails an empty JavaScript shell that blocks AI assistants", () => {
    const r = scoreAudit(
      inputs({
        homepage: ok(SHELL_HTML),
        robots: ok("User-agent: ChatGPT-User\nDisallow: /\nUser-agent: Claude-User\nDisallow: /\n", "text/plain"),
        llms: missing,
        llmsFull: missing,
        sitemap: missing,
        markdown: ok(SHELL_HTML),
      }),
    );
    expect(r.score).toBeLessThan(50);
    expect(r.grade).toBe("F");
    expect(r.checks.find((c) => c.id === "ssr")?.status).toBe("fail");
    expect(r.checks.find((c) => c.id === "llms_txt")?.status).toBe("fail");
    expect(r.checks.find((c) => c.id === "ai_answer_bots")?.status).toBe("warn");
  });

  it("uses Firecrawl's rendered view to measure server rendering", () => {
    const r = scoreAudit(inputs({ homepage: ok(SHELL_HTML), rendered: { markdown: words(400) }, map: [] }));
    const ssr = r.checks.find((c) => c.id === "ssr")!;
    expect(ssr.status).toBe("fail");
    expect(ssr.summary).toContain("Only");
    expect(r.stats.renderedWords).toBe(400);
    expect(r.checks.find((c) => c.id === "site_map_depth")?.status).toBe("warn");
  });

  it("credits a successful live agent run and penalises a failed one", () => {
    const good = scoreAudit(inputs({ agent: { status: "success", found: true, url: "https://acme.test/pricing", steps: 2 } }));
    const bad = scoreAudit(inputs({ agent: { status: "partial", found: false } }));
    expect(good.checks.find((c) => c.id === "agent_task")?.status).toBe("pass");
    expect(bad.checks.find((c) => c.id === "agent_task")?.status).toBe("warn");
    expect(good.score).toBeGreaterThan(bad.score);
  });

  it("skips the live agent check when Anchor Browser itself is unavailable", () => {
    const none = scoreAudit(inputs({}));
    const down = scoreAudit(inputs({ agent: { status: "unavailable", found: false, error: "Anchor Browser 402: Insufficient credits balance" } }));
    expect(down.checks.find((c) => c.id === "agent_task")?.status).toBe("skip");
    expect(down.score).toBe(none.score);
  });

  it("handles a site that doesn't answer", () => {
    const r = scoreAudit(inputs({ homepage: null, robots: null, llms: null, llmsFull: null, sitemap: null, markdown: null }));
    expect(r.checks.find((c) => c.id === "reachable")?.status).toBe("fail");
    expect(r.grade).toBe("F");
  });

  it("grades on fixed bands", () => {
    expect([95, 85, 70, 55, 10].map(gradeFor)).toEqual(["A", "B", "C", "D", "F"]);
  });
});

describe("url safety", () => {
  it("normalises what people type to the homepage", () => {
    expect(normalizeSiteUrl("Stripe.com/pricing?x=1")).toEqual({ url: "https://stripe.com/", domain: "stripe.com" });
    expect(normalizeSiteUrl("http://www.example.org")).toEqual({ url: "http://www.example.org/", domain: "example.org" });
  });
  it("rejects private, local and odd addresses", () => {
    for (const bad of ["localhost", "http://127.0.0.1", "10.0.0.5", "http://[::1]/", "ftp://a.com", "https://a.com:8443", "intranet", "printer.local", "http://169.254.169.254/"]) {
      expect(() => normalizeSiteUrl(bad), bad).toThrow(InvalidUrlError);
    }
    expect(isPrivateAddress("8.8.8.8")).toBe(false);
    expect(isPrivateAddress("192.168.1.1")).toBe(true);
  });
});

describe("agent output", () => {
  it("reads structured results wherever they are nested", () => {
    expect(readAgentResult({ data: { result: { found: true, url: "https://a.test/p", summary: "S" } } })).toMatchObject({ found: true, url: "https://a.test/p" });
    expect(readAgentResult({ data: { result: { result: '{"found":true,"summary":"S","steps":3}' } } })).toMatchObject({ found: true, steps: 3 });
    expect(readAgentResult({ data: { result: "plain words" } })).toMatchObject({ found: false, summary: "plain words" });
  });
});

describe("badge", () => {
  it("renders an escaped SVG", () => {
    const svg = badgeSvg({ grade: "A", score: 93 });
    expect(svg).toContain("A · 93");
    expect(svg.startsWith("<svg")).toBe(true);
    expect(badgeSvg({ label: "<x>" })).toContain("&lt;x&gt;");
  });
});

describe("comparing two sites", () => {
  const row = (id: string, status: string, score: number, weight = 4) =>
    ({ id, category: "access", title: id, status, score, weight, summary: `${id} ${status}`, fix: status === "pass" ? undefined : `fix ${id}` });

  it("puts each gap on the winning side, biggest first, with the loser's fix", () => {
    const left = [row("a", "pass", 1), row("b", "warn", 0.5), row("c", "pass", 1, 8), row("d", "pass", 1)];
    const right = [row("a", "warn", 0.5), row("b", "pass", 1), row("c", "fail", 0, 8), row("d", "pass", 1)];
    const r = compareChecks(left, right);
    expect(r.leftAhead.map((g) => [g.id, g.points])).toEqual([["c", 8], ["a", 2]]);
    expect(r.leftAhead[0].behind.fix).toBe("fix c");
    expect(r.rightAhead.map((g) => g.id)).toEqual(["b"]);
    expect(r.tied).toBe(1);
  });

  it("never counts a check that was skipped or missing on one side as a win", () => {
    const r = compareChecks([row("a", "pass", 1), row("b", "skip", 0), row("c", "pass", 1)], [row("a", "skip", 0), row("b", "skip", 0)]);
    expect(r).toEqual({ leftAhead: [], rightAhead: [], tied: 0, notCompared: 2 });
  });

  it("mirrors when the two sites are swapped", () => {
    const good = scoreAudit(inputs()).checks;
    const bad = scoreAudit(inputs({ homepage: ok(SHELL_HTML), llms: missing })).checks;
    const one = compareChecks(good, bad);
    const two = compareChecks(bad, good);
    expect(one.leftAhead).toEqual(two.rightAhead);
    expect(one.leftAhead.length).toBeGreaterThan(0);
  });
});

describe("checking the agent's answer", () => {
  const claim = { found: true, url: "https://www.acme.test/pricing/" };
  const at = (url: string, title = "Pricing | Acme") => [{ url: "about:blank", title: "" }, { url, title }];

  it("confirms only a page that is really open", () => {
    expect(verifyClaim(claim, at("https://acme.test/pricing"))).toBe("confirmed");
    expect(verifyClaim(claim, at("https://acme.test/"))).toBe("unconfirmed");
    expect(verifyClaim({ found: true }, at("https://acme.test/"))).toBe("unconfirmed");
    expect(verifyClaim({ found: false }, at("https://acme.test/"))).toBe("not_found");
  });
  it("reports a security check as blocked, even when the agent claims success", () => {
    expect(verifyClaim(claim, at("https://acme.test/pricing", "Just a moment..."))).toBe("blocked");
    expect(verifyClaim({ found: false, blocked: true }, at("https://acme.test/", "acme.test"))).toBe("blocked");
  });
  it("says nothing when the browser can't be read", () => {
    expect(verifyClaim(claim, null)).toBe("unknown");
    expect(verifyClaim(claim, [])).toBe("unknown");
  });
  it("scores a blocked agent as a failure with its own fix", () => {
    const c = scoreAudit(inputs({ agent: { status: "blocked", found: false, verified: true } })).checks.find((x) => x.id === "agent_task");
    expect(c?.status).toBe("fail");
    expect(c?.fix).toContain("bot challenge");
  });
});
