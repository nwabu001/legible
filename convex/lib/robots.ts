/**
 * robots.txt reading for AI agents.
 *
 * Implements the matching rules of RFC 9309: a crawler obeys the most specific
 * group that names it (falling back to "*"), and within that group the longest
 * matching rule wins, with Allow winning a tie.
 */

export type AiAgentKind = "search" | "user" | "training";

export type AiAgent = {
  token: string;
  owner: string;
  kind: AiAgentKind;
};

/**
 * The AI user agents Legible reports on. "search" and "user" agents fetch pages
 * to answer a person right now, so blocking them makes a site invisible in AI
 * answers. "training" agents collect data for model training; blocking them is
 * a legitimate choice and is reported without a penalty.
 */
export const AI_AGENTS: AiAgent[] = [
  { token: "OAI-SearchBot", owner: "OpenAI", kind: "search" },
  { token: "ChatGPT-User", owner: "OpenAI", kind: "user" },
  { token: "GPTBot", owner: "OpenAI", kind: "training" },
  { token: "Claude-SearchBot", owner: "Anthropic", kind: "search" },
  { token: "Claude-User", owner: "Anthropic", kind: "user" },
  { token: "ClaudeBot", owner: "Anthropic", kind: "training" },
  { token: "PerplexityBot", owner: "Perplexity", kind: "search" },
  { token: "Perplexity-User", owner: "Perplexity", kind: "user" },
  { token: "Google-Extended", owner: "Google", kind: "training" },
  { token: "Applebot-Extended", owner: "Apple", kind: "training" },
  { token: "CCBot", owner: "Common Crawl", kind: "training" },
  { token: "meta-externalagent", owner: "Meta", kind: "training" },
];

type Rule = { allow: boolean; path: string };
type Group = { agents: string[]; rules: Rule[] };

export type ParsedRobots = {
  groups: Group[];
  sitemaps: string[];
};

export function parseRobots(txt: string): ParsedRobots {
  const groups: Group[] = [];
  const sitemaps: string[] = [];
  let current: Group | null = null;
  let lastWasAgent = false;

  for (const rawLine of txt.split(/\r?\n/)) {
    const line = rawLine.replace(/#.*$/, "").trim();
    if (!line) continue;
    const idx = line.indexOf(":");
    if (idx === -1) continue;
    const key = line.slice(0, idx).trim().toLowerCase();
    const value = line.slice(idx + 1).trim();

    if (key === "user-agent") {
      if (!current || !lastWasAgent) {
        current = { agents: [], rules: [] };
        groups.push(current);
      }
      current.agents.push(value.toLowerCase());
      lastWasAgent = true;
      continue;
    }
    if (key === "sitemap") {
      if (value) sitemaps.push(value);
      continue;
    }
    lastWasAgent = false;
    if (!current) continue;
    if (key === "allow" || key === "disallow") {
      // An empty Disallow means "allow everything" and adds no rule.
      if (key === "disallow" && value === "") continue;
      current.rules.push({ allow: key === "allow", path: value });
    }
  }
  return { groups, sitemaps };
}

function ruleMatches(pattern: string, path: string): boolean {
  const anchored = pattern.endsWith("$");
  const body = anchored ? pattern.slice(0, -1) : pattern;
  const re = new RegExp(
    "^" + body.split("*").map((p) => p.replace(/[.+?^${}()|[\]\\]/g, "\\$&")).join(".*") + (anchored ? "$" : ""),
  );
  return re.test(path);
}

function groupFor(robots: ParsedRobots, token: string): Group | null {
  const t = token.toLowerCase();
  const named = robots.groups.filter((g) => g.agents.some((a) => a !== "*" && t.startsWith(a)));
  if (named.length) {
    // Merge every group that names this agent, as major crawlers do.
    return { agents: [t], rules: named.flatMap((g) => g.rules) };
  }
  const star = robots.groups.filter((g) => g.agents.includes("*"));
  return star.length ? { agents: ["*"], rules: star.flatMap((g) => g.rules) } : null;
}

/** Whether `token` may fetch `path` under these robots rules. */
export function isAllowed(robots: ParsedRobots, token: string, path = "/"): boolean {
  const group = groupFor(robots, token);
  if (!group) return true;
  let best: Rule | null = null;
  for (const rule of group.rules) {
    if (!ruleMatches(rule.path, path)) continue;
    if (
      !best ||
      rule.path.length > best.path.length ||
      (rule.path.length === best.path.length && rule.allow && !best.allow)
    ) {
      best = rule;
    }
  }
  return best ? best.allow : true;
}

/** Whether the agent is named explicitly (rather than covered by "*"). */
export function isNamed(robots: ParsedRobots, token: string): boolean {
  const t = token.toLowerCase();
  return robots.groups.some((g) => g.agents.some((a) => a !== "*" && t.startsWith(a)));
}
