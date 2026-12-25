/**
 * The Legible scoring model.
 *
 * Everything here is a pure function of what was fetched, so a score can be
 * reproduced exactly from its inputs and the rules are unit tested. The engine
 * (convex/engine.ts) does the network work and hands the results to
 * `scoreAudit`.
 */
import {
  collapse,
  estimateTokens,
  findLink,
  findMeta,
  parseHtml,
  wordCount,
  type ParsedHtml,
  type Tag,
} from "./html";
import { AI_AGENTS, isAllowed, isNamed, parseRobots } from "./robots";
import { generateLlmsTxt, validateLlmsTxt, type PageLink } from "./llms";

export type CheckStatus = "pass" | "warn" | "fail" | "skip";

export type CategoryKey = "access" | "discovery" | "readability" | "structure" | "action";

export const CATEGORIES: { key: CategoryKey; label: string; blurb: string }[] = [
  { key: "access", label: "AI access", blurb: "Can AI search and assistant agents fetch the site at all?" },
  { key: "discovery", label: "Discoverability", blurb: "Can an agent find the pages that matter without guessing?" },
  { key: "readability", label: "Readability", blurb: "Is the content there without running JavaScript, and cheap to read?" },
  { key: "structure", label: "Structure", blurb: "Does the markup say what things are, not only how they look?" },
  { key: "action", label: "Actionability", blurb: "Can an agent act on the site for a person: navigate, find, fill in?" },
];

export type Check = {
  id: string;
  category: CategoryKey;
  title: string;
  status: CheckStatus;
  /** 0..1 credit for this check. */
  score: number;
  weight: number;
  summary: string;
  fix?: string;
  evidence?: string[];
};

export type Fetched = {
  status: number;
  contentType: string;
  body: string;
  ms?: number;
} | null;

export type AgentRun = {
  status: "success" | "partial" | "blocked" | "failed" | "unavailable";
  found: boolean;
  /** True when the result was checked against the page open in the agent's browser. */
  verified?: boolean;
  url?: string;
  summary?: string;
  steps?: number;
  durationMs?: number;
  error?: string;
} | null;

export type AuditInputs = {
  url: string;
  homepage: Fetched;
  robots: Fetched;
  llms: Fetched;
  llmsFull: Fetched;
  sitemap: Fetched;
  markdown: Fetched;
  /** Firecrawl's rendered view of the homepage, when Firecrawl is configured. */
  rendered?: { markdown: string; title?: string; description?: string } | null;
  /** Firecrawl's site map, when Firecrawl is configured. */
  map?: PageLink[] | null;
  /** Anchor Browser agent run, when Anchor Browser is configured. */
  agent?: AgentRun;
};

export type AiBotRow = { token: string; owner: string; kind: string; allowed: boolean; named: boolean };

export type AuditResult = {
  score: number;
  grade: string;
  categories: { key: CategoryKey; label: string; score: number | null; checks: number }[];
  checks: Check[];
  stats: {
    htmlBytes: number;
    htmlTokens: number;
    markdownTokens: number | null;
    rawWords: number;
    renderedWords: number | null;
    pagesDiscovered: number;
    jsonLdTypes: string[];
    aiBots: AiBotRow[];
    responseMs: number | null;
  };
  title: string;
  description: string;
  rawTextPreview: string;
  markdownPreview: string | null;
  llmsTxt: string;
};

const ok = (s: Fetched): s is NonNullable<Fetched> => !!s && s.status >= 200 && s.status < 300;

export function gradeFor(score: number): string {
  if (score >= 90) return "A";
  if (score >= 80) return "B";
  if (score >= 65) return "C";
  if (score >= 50) return "D";
  return "F";
}

function mk(
  id: string,
  category: CategoryKey,
  weight: number,
  title: string,
  status: CheckStatus,
  summary: string,
  extra: { fix?: string; evidence?: string[]; score?: number } = {},
): Check {
  const score =
    extra.score ?? (status === "pass" ? 1 : status === "warn" ? 0.5 : status === "fail" ? 0 : 0);
  return { id, category, weight, title, status, summary, score, fix: extra.fix, evidence: extra.evidence };
}

function pct(n: number): string {
  return `${Math.round(n * 100)}%`;
}

function jsonLdTypes(blocks: string[]): string[] {
  const types = new Set<string>();
  const visit = (v: unknown) => {
    if (!v || typeof v !== "object") return;
    if (Array.isArray(v)) return v.forEach(visit);
    const o = v as Record<string, unknown>;
    const t = o["@type"];
    if (typeof t === "string") types.add(t);
    else if (Array.isArray(t)) t.forEach((x) => typeof x === "string" && types.add(x));
    if (o["@graph"]) visit(o["@graph"]);
  };
  for (const b of blocks) {
    try {
      visit(JSON.parse(b));
    } catch {
      /* malformed JSON-LD is reported by the check */
    }
  }
  return [...types].sort();
}

const GENERIC_LINK = /^(click here|here|read more|learn more|more|link|this|go|details|continue|see more)$/i;

function accessibleName(t: Tag): string {
  return collapse(t.attrs["aria-label"] ?? t.text ?? t.attrs.title ?? t.attrs.value ?? "");
}

/** Detect pages whose body is an empty app shell that only JavaScript fills in. */
function looksLikeAppShell(p: ParsedHtml): boolean {
  const ids = p.tags.filter((t) => t.name === "div" && t.attrs.id).map((t) => t.attrs.id);
  const shellId = ids.some((id) => ["root", "app", "__next", "__nuxt", "svelte", "main-app"].includes(id));
  return shellId && wordCount(p.text) < 60;
}

export function scoreAudit(input: AuditInputs): AuditResult {
  const checks: Check[] = [];
  const origin = new URL(input.url).origin;
  const html = ok(input.homepage) ? input.homepage.body : "";
  const page = parseHtml(html);
  const rawWords = wordCount(page.text);

  // ---------------------------------------------------------------- access
  const robots = ok(input.robots) && !/<html/i.test(input.robots.body) ? parseRobots(input.robots.body) : null;
  const aiBots: AiBotRow[] = AI_AGENTS.map((a) => ({
    token: a.token,
    owner: a.owner,
    kind: a.kind,
    allowed: robots ? isAllowed(robots, a.token, "/") : true,
    named: robots ? isNamed(robots, a.token) : false,
  }));
  const answerBots = aiBots.filter((b) => b.kind !== "training");
  const blockedAnswer = answerBots.filter((b) => !b.allowed);
  const blockedTraining = aiBots.filter((b) => b.kind === "training" && !b.allowed);

  const homeStatus = input.homepage ? input.homepage.status : null;
  if (!ok(input.homepage)) {
    checks.push(
      mk("reachable", "access", 3, "Homepage reachable", "fail",
        homeStatus !== null ? `The homepage answered with HTTP ${homeStatus}.` : "The homepage could not be fetched.",
        { fix: "Make sure the homepage returns 200 to ordinary HTTP clients, not only to browsers. Some bot shields return 403 to every agent." }),
    );
  } else {
    checks.push(mk("reachable", "access", 3, "Homepage reachable", "pass", `The homepage answered 200 in ${input.homepage.ms ?? "?"} ms.`));
  }

  checks.push(
    blockedAnswer.length === 0
      ? mk("ai_answer_bots", "access", 4, "AI search and assistant agents allowed", "pass",
          "Every AI search and assistant agent Legible checks may fetch the homepage.",
          { evidence: answerBots.map((b) => `${b.token} (${b.owner}): allowed`) })
      : mk("ai_answer_bots", "access", 4, "AI search and assistant agents allowed",
          blockedAnswer.length === answerBots.length ? "fail" : "warn",
          `${blockedAnswer.length} of ${answerBots.length} AI search and assistant agents are blocked in robots.txt, so answers in ${[...new Set(blockedAnswer.map((b) => b.owner))].join(", ")} can't cite this site.`,
          {
            score: 1 - blockedAnswer.length / answerBots.length,
            fix: `Allow the agents that fetch pages for people (${blockedAnswer.map((b) => b.token).join(", ")}). You can still block training crawlers separately.`,
            evidence: blockedAnswer.map((b) => `${b.token} (${b.owner}): blocked`),
          }),
  );

  checks.push(
    mk("ai_training_policy", "access", 1, "Training crawler policy is explicit",
      blockedTraining.length > 0 || aiBots.some((b) => b.kind === "training" && b.named) ? "pass" : "warn",
      blockedTraining.length > 0
        ? `robots.txt opts out of ${blockedTraining.length} training crawler${blockedTraining.length > 1 ? "s" : ""} (${blockedTraining.map((b) => b.token).join(", ")}). That is a valid choice and costs no points.`
        : aiBots.some((b) => b.kind === "training" && b.named)
          ? "robots.txt names training crawlers explicitly."
          : "robots.txt doesn't say anything about AI training crawlers, so they follow the default rules.",
      { fix: "Decide whether model-training crawlers (GPTBot, ClaudeBot, Google-Extended, CCBot) may use your content, and say so in robots.txt." }),
  );

  checks.push(
    robots
      ? mk("robots", "access", 1, "robots.txt present", "pass", `robots.txt has ${robots.groups.length} group${robots.groups.length === 1 ? "" : "s"} of rules.`)
      : mk("robots", "access", 1, "robots.txt present", "warn", "No robots.txt was found. Agents fall back to defaults.",
          { fix: "Publish /robots.txt with your crawler policy and a Sitemap line." }),
  );

  // ------------------------------------------------------------- discovery
  const llms = ok(input.llms) ? validateLlmsTxt(input.llms.body) : null;
  if (!llms) {
    checks.push(mk("llms_txt", "discovery", 5, "llms.txt published", "fail",
      "There is no /llms.txt, so agents have to crawl to find your key pages.",
      { fix: "Publish the llms.txt draft below at /llms.txt and edit it to point at your most useful pages." }));
  } else if (!llms.valid) {
    checks.push(mk("llms_txt", "discovery", 5, "llms.txt published", "warn",
      "/llms.txt exists but doesn't follow the format agents expect.", { fix: llms.problems.join(" "), evidence: llms.problems }));
  } else {
    checks.push(mk("llms_txt", "discovery", 5, "llms.txt published", "pass",
      `/llms.txt lists ${llms.links} link${llms.links === 1 ? "" : "s"} in ${llms.sections} section${llms.sections === 1 ? "" : "s"}.`,
      { evidence: llms.problems }));
  }

  checks.push(
    ok(input.llmsFull)
      ? mk("llms_full", "discovery", 1, "llms-full.txt for deep reading", "pass", "/llms-full.txt is available for agents that want everything at once.")
      : mk("llms_full", "discovery", 1, "llms-full.txt for deep reading", "warn", "No /llms-full.txt. It's optional, and useful for docs-heavy sites.",
          { fix: "If you have documentation, publish its full text as Markdown at /llms-full.txt." }),
  );

  const sitemapListed = robots ? robots.sitemaps.length > 0 : false;
  const sitemapOk = ok(input.sitemap) && /<(urlset|sitemapindex)/i.test(input.sitemap.body);
  checks.push(
    sitemapOk
      ? mk("sitemap", "discovery", 2, "XML sitemap", "pass",
          `A sitemap is published${sitemapListed ? " and declared in robots.txt" : ""}.`,
          sitemapListed ? {} : { score: 0.75, fix: "Add a `Sitemap:` line to robots.txt so agents find it without guessing." })
      : mk("sitemap", "discovery", 2, "XML sitemap", "fail", "No XML sitemap was found at the usual places.",
          { fix: "Publish /sitemap.xml and declare it in robots.txt." }),
  );

  const mdNegotiated = ok(input.markdown) && /markdown|text\/plain/i.test(input.markdown.contentType) && !/<html/i.test(input.markdown.body.slice(0, 500));
  checks.push(
    mdNegotiated
      ? mk("markdown_negotiation", "discovery", 2, "Markdown on request", "pass", "The site returns Markdown when an agent asks for `Accept: text/markdown`.")
      : mk("markdown_negotiation", "discovery", 2, "Markdown on request", "warn",
          "Asking for Markdown returns HTML. Agents have to strip the markup themselves.",
          { fix: "Serve a Markdown version of key pages when the request's Accept header prefers text/markdown, or at the same path with .md appended." }),
  );

  const discovered = input.map?.length ?? page.tags.filter((t) => t.name === "a" && t.attrs.href).length;
  if (input.map) {
    checks.push(
      input.map.length >= 5
        ? mk("site_map_depth", "discovery", 2, "Pages reachable by agents", "pass", `Firecrawl mapped ${input.map.length} public pages from the homepage and sitemap.`)
        : mk("site_map_depth", "discovery", 2, "Pages reachable by agents", "warn", `Firecrawl could only map ${input.map.length} page${input.map.length === 1 ? "" : "s"}. Most of the site isn't linked in a way agents follow.`,
            { fix: "Link important pages with plain <a href> links and list them in your sitemap." }),
    );
  } else {
    checks.push(mk("site_map_depth", "discovery", 2, "Pages reachable by agents", "skip", "Site mapping needs Firecrawl, which isn't configured on this deployment."));
  }

  // ----------------------------------------------------------- readability
  const shell = looksLikeAppShell(page);
  const renderedWords = input.rendered ? wordCount(input.rendered.markdown) : null;
  if (input.rendered && renderedWords) {
    const ratio = Math.min(1, rawWords / Math.max(1, renderedWords));
    checks.push(
      ratio >= 0.7
        ? mk("ssr", "readability", 6, "Content visible without JavaScript", "pass",
            `${pct(ratio)} of the words a browser shows are already in the raw HTML.`, { score: 1 })
        : mk("ssr", "readability", 6, "Content visible without JavaScript", ratio >= 0.3 ? "warn" : "fail",
            `Only ${pct(ratio)} of the visible words are in the raw HTML (${rawWords} of ${renderedWords}). Agents that don't run JavaScript miss the rest.`,
            { score: ratio, fix: "Render the main content on the server (SSR or static generation) so it is in the first HTML response." }),
    );
  } else {
    checks.push(
      shell
        ? mk("ssr", "readability", 6, "Content visible without JavaScript", "fail",
            `The raw HTML is an empty app shell with ${rawWords} words. Agents that don't run JavaScript see almost nothing.`,
            { fix: "Render the main content on the server (SSR or static generation) so it is in the first HTML response." })
        : rawWords >= 150
          ? mk("ssr", "readability", 6, "Content visible without JavaScript", "pass", `The raw HTML already carries ${rawWords} words of readable text.`)
          : mk("ssr", "readability", 6, "Content visible without JavaScript", "warn", `The raw HTML has only ${rawWords} words of text.`,
              { fix: "Put the page's main content in the HTML itself rather than loading it with scripts." }),
    );
  }

  const textRatio = page.bytes ? page.text.length / page.bytes : 0;
  checks.push(
    textRatio >= 0.1
      ? mk("signal_ratio", "readability", 3, "Signal-to-markup ratio", "pass", `${pct(textRatio)} of the HTML is readable text.`)
      : mk("signal_ratio", "readability", 3, "Signal-to-markup ratio", textRatio >= 0.03 ? "warn" : "fail",
          `Only ${(textRatio * 100).toFixed(1)}% of the HTML is readable text. Agents pay for every byte of markup in their context window.`,
          { score: Math.min(1, textRatio / 0.1), fix: "Move inline scripts, styles and SVG sprites to external files, and trim unused markup." }),
  );

  const kb = page.bytes / 1024;
  checks.push(
    kb <= 300
      ? mk("weight", "readability", 2, "Lean HTML", "pass", `The homepage HTML is ${kb.toFixed(0)} KB.`)
      : mk("weight", "readability", 2, "Lean HTML", kb <= 1024 ? "warn" : "fail",
          `The homepage HTML is ${kb.toFixed(0)} KB, about ${estimateTokens(html).toLocaleString("en-US")} tokens for an agent to read.`,
          { fix: "Keep the HTML under 300 KB by moving inline data and assets out of the document." }),
  );

  const title = page.title || input.rendered?.title || "";
  const description = findMeta(page.tags, "description") ?? input.rendered?.description ?? "";
  checks.push(
    title && description
      ? mk("meta", "readability", 2, "Title and description", "pass", `Title and meta description are set.`, { evidence: [title, description].map((s) => s.slice(0, 160)) })
      : mk("meta", "readability", 2, "Title and description", title || description ? "warn" : "fail",
          `${title ? "" : "No <title>. "}${description ? "" : "No meta description. "}Agents use these to decide whether a page answers the question.`,
          { fix: "Give every page a specific <title> and a one-sentence meta description." }),
  );

  checks.push(
    page.htmlLang
      ? mk("lang", "readability", 1, "Language declared", "pass", `The page declares lang="${page.htmlLang}".`)
      : mk("lang", "readability", 1, "Language declared", "warn", "The <html> tag has no lang attribute.", { fix: 'Add lang to the html tag, for example <html lang="en">.' }),
  );

  // ------------------------------------------------------------- structure
  const h1s = page.tags.filter((t) => t.name === "h1");
  const headings = page.tags.filter((t) => /^h[1-6]$/.test(t.name)).map((t) => Number(t.name[1]));
  let skips = 0;
  for (let i = 1; i < headings.length; i++) if (headings[i] - headings[i - 1] > 1) skips++;
  checks.push(
    h1s.length === 1 && skips === 0
      ? mk("headings", "structure", 3, "Heading outline", "pass", `One H1 ("${(h1s[0].text ?? "").slice(0, 60)}") and ${headings.length} headings in order.`)
      : mk("headings", "structure", 3, "Heading outline", h1s.length === 0 ? "fail" : "warn",
          `${h1s.length === 0 ? "No H1." : h1s.length > 1 ? `${h1s.length} H1s.` : "One H1."}${skips ? ` ${skips} skipped heading level${skips > 1 ? "s" : ""}.` : ""} Agents use headings to split a page into answerable sections.`,
          { fix: "Use exactly one H1 for the page's subject, then H2 and H3 in order without skipping levels." }),
  );

  const landmarks = ["main", "nav", "header", "footer"].filter((n) => page.tags.some((t) => t.name === n || t.attrs.role === (n === "header" ? "banner" : n === "footer" ? "contentinfo" : n === "nav" ? "navigation" : n)));
  checks.push(
    landmarks.includes("main") && landmarks.length >= 3
      ? mk("landmarks", "structure", 2, "Semantic landmarks", "pass", `Uses ${landmarks.map((l) => `<${l}>`).join(", ")}.`)
      : mk("landmarks", "structure", 2, "Semantic landmarks", landmarks.length ? "warn" : "fail",
          landmarks.length ? `Only ${landmarks.map((l) => `<${l}>`).join(", ")} found${landmarks.includes("main") ? "" : "; there is no <main>"}.` : "No semantic landmarks. The page is built from anonymous <div>s.",
          { score: landmarks.length / 4, fix: "Wrap the primary content in <main>, navigation in <nav>, and use <header> and <footer>." }),
  );

  const types = jsonLdTypes(page.jsonLd);
  const malformed = page.jsonLd.filter((b) => {
    try { JSON.parse(b); return false; } catch { return true; }
  }).length;
  checks.push(
    types.length && !malformed
      ? mk("structured_data", "structure", 4, "Structured data (JSON-LD)", "pass", `Describes itself as ${types.slice(0, 6).join(", ")}.`, { evidence: types })
      : mk("structured_data", "structure", 4, "Structured data (JSON-LD)", types.length ? "warn" : "fail",
          types.length ? `${malformed} JSON-LD block${malformed > 1 ? "s don't" : " doesn't"} parse.` : "No schema.org JSON-LD. Agents have to guess what this organisation, product or article is.",
          { fix: "Add JSON-LD for your Organization and WebSite, plus Product, Article or FAQPage where they apply." }),
  );

  const og = ["og:title", "og:description", "og:image"].filter((k) => findMeta(page.tags, k));
  const canonical = findLink(page.tags, "canonical");
  checks.push(
    og.length === 3 && canonical
      ? mk("og_canonical", "structure", 2, "Open Graph and canonical URL", "pass", "Open Graph tags and a canonical URL are set.")
      : mk("og_canonical", "structure", 2, "Open Graph and canonical URL", og.length || canonical ? "warn" : "fail",
          `${og.length}/3 Open Graph tags${canonical ? "" : ", no canonical link"}.`,
          { score: (og.length + (canonical ? 1 : 0)) / 4, fix: "Add og:title, og:description, og:image and <link rel=\"canonical\">." }),
  );

  const imgs = page.tags.filter((t) => t.name === "img");
  const withAlt = imgs.filter((t) => "alt" in t.attrs).length;
  checks.push(
    imgs.length === 0
      ? mk("img_alt", "structure", 2, "Images described", "pass", "No images in the HTML to describe.")
      : withAlt / imgs.length >= 0.9
        ? mk("img_alt", "structure", 2, "Images described", "pass", `${withAlt} of ${imgs.length} images have alt text.`)
        : mk("img_alt", "structure", 2, "Images described", withAlt / imgs.length >= 0.5 ? "warn" : "fail",
            `${imgs.length - withAlt} of ${imgs.length} images have no alt text.`,
            { score: withAlt / imgs.length, fix: "Give informative images a short alt text and decorative ones alt=\"\"." }),
  );

  // ---------------------------------------------------------------- action
  const links = page.tags.filter((t) => t.name === "a" && t.attrs.href && !t.attrs.href.startsWith("#"));
  const vague = links.filter((t) => {
    const n = accessibleName(t);
    return !n || GENERIC_LINK.test(n);
  });
  checks.push(
    links.length === 0
      ? mk("link_text", "action", 3, "Descriptive links", "fail", "No plain links in the HTML. Agents can't navigate without them.",
          { fix: "Use <a href> links for navigation instead of click handlers on other elements." })
      : vague.length / links.length <= 0.1
        ? mk("link_text", "action", 3, "Descriptive links", "pass", `${links.length - vague.length} of ${links.length} links say where they go.`)
        : mk("link_text", "action", 3, "Descriptive links", vague.length / links.length <= 0.3 ? "warn" : "fail",
            `${vague.length} of ${links.length} links have no text or say only "click here" or "learn more".`,
            { score: 1 - vague.length / links.length, fix: "Write link text that names the destination, or add an aria-label.",
              evidence: [...new Set(vague.map((t) => t.attrs.href))].slice(0, 6) }),
  );

  const controls = page.tags.filter((t) => (t.name === "input" && !["hidden", "submit", "button", "image", "reset"].includes((t.attrs.type ?? "").toLowerCase())) || t.name === "select" || t.name === "textarea");
  const labelFor = new Set(page.tags.filter((t) => t.name === "label" && t.attrs.for).map((t) => t.attrs.for));
  const labelled = controls.filter((t) => t.attrs["aria-label"] || t.attrs["aria-labelledby"] || (t.attrs.id && labelFor.has(t.attrs.id)) || t.attrs.title).length;
  const buttons = page.tags.filter((t) => t.name === "button");
  const namedButtons = buttons.filter((t) => accessibleName(t)).length;
  const total = controls.length + buttons.length;
  const good = labelled + namedButtons;
  checks.push(
    total === 0
      ? mk("controls", "action", 3, "Labelled controls", "pass", "No form controls on the homepage.")
      : good / total >= 0.9
        ? mk("controls", "action", 3, "Labelled controls", "pass", `${good} of ${total} buttons and fields have a name an agent can target.`)
        : mk("controls", "action", 3, "Labelled controls", good / total >= 0.6 ? "warn" : "fail",
            `${total - good} of ${total} buttons and fields have no accessible name, so an agent can't tell them apart.`,
            { score: good / total, fix: "Give every field a <label for> or aria-label, and every icon button an aria-label." }),
  );

  if (input.agent) {
    const a = input.agent;
    checks.push(
      a.status === "unavailable"
        ? mk("agent_task", "action", 6, "A live agent completed a task", "skip",
            `The live agent test couldn't run this time because Anchor Browser was unavailable${a.error ? ` (${a.error.slice(0, 120)})` : ""}, so it doesn't count toward the score.`)
        : a.found && a.status === "success"
        ? mk("agent_task", "action", 6, "A live agent completed a task", "pass",
            `An Anchor Browser agent found the page a visitor needs${a.steps ? ` in ${a.steps} ${a.steps === 1 ? "step" : "steps"}` : ""}${a.durationMs ? ` (${(a.durationMs / 1000).toFixed(0)} s)` : ""}.${a.summary ? ` It reported: "${a.summary.slice(0, 200)}"` : ""}`,
            { evidence: a.url ? [a.url] : undefined })
        : a.status === "blocked"
        ? mk("agent_task", "action", 6, "A live agent completed a task", "fail",
            "A security check stopped the Anchor Browser agent before it could find pricing or contact details.",
            { fix: "Let well-behaved agents reach public pages: relax the bot challenge on your homepage, pricing and contact pages, or allow verified agents in your bot-protection settings." })
        : mk("agent_task", "action", 6, "A live agent completed a task", a.status === "partial" ? "warn" : "fail",
            a.error ? `The Anchor Browser agent couldn't finish: ${a.error.slice(0, 200)}` : `The Anchor Browser agent couldn't find pricing or contact details from the homepage.${a.summary ? ` It said: "${a.summary.slice(0, 200)}"` : ""}`,
            { fix: "Link pricing, contact and sign-up pages from the main navigation with clear labels, and avoid hiding them behind hover-only menus or pop-ups." }),
    );
  } else {
    checks.push(mk("agent_task", "action", 6, "A live agent completed a task", "skip", "The live agent test needs Anchor Browser, which isn't configured on this deployment."));
  }

  // ---------------------------------------------------------------- totals
  const counted = checks.filter((c) => c.status !== "skip");
  const totalWeight = counted.reduce((s, c) => s + c.weight, 0);
  const score = totalWeight ? Math.round((counted.reduce((s, c) => s + c.weight * c.score, 0) / totalWeight) * 100) : 0;

  const categories = CATEGORIES.map((cat) => {
    const cs = counted.filter((c) => c.category === cat.key);
    const w = cs.reduce((s, c) => s + c.weight, 0);
    return {
      key: cat.key,
      label: cat.label,
      score: w ? Math.round((cs.reduce((s, c) => s + c.weight * c.score, 0) / w) * 100) : null,
      checks: cs.length,
    };
  });

  const pages: PageLink[] = input.map?.length
    ? input.map
    : links.map((t) => ({ url: t.attrs.href, title: accessibleName(t) }));

  const llmsTxt = generateLlmsTxt({
    origin,
    name: findMeta(page.tags, "og:site_name") ?? (title.split(/\s[|\-–—·]\s/)[0] || new URL(origin).hostname),
    summary: description,
    pages,
  });

  const markdown = input.rendered?.markdown ?? null;
  return {
    score,
    grade: gradeFor(score),
    categories,
    checks,
    stats: {
      htmlBytes: page.bytes,
      htmlTokens: estimateTokens(html),
      markdownTokens: markdown ? estimateTokens(markdown) : null,
      rawWords,
      renderedWords,
      pagesDiscovered: discovered,
      jsonLdTypes: types,
      aiBots,
      responseMs: input.homepage?.ms ?? null,
    },
    title: title.slice(0, 200),
    description: description.slice(0, 400),
    rawTextPreview: page.text.slice(0, 4000),
    markdownPreview: markdown ? markdown.slice(0, 4000) : null,
    llmsTxt,
  };
}
