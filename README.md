<p align="center">
  <img src="brand/logo-lockup.png" alt="Legible" width="360" />
</p>

<h3 align="center">See your website the way AI agents do.</h3>

<p align="center">
  Legible is a Lighthouse for AI agents. It audits how well ChatGPT, Claude, Perplexity and browser agents can
  <b>reach</b>, <b>read</b>, <b>understand</b> and <b>act on</b> a website, then tells you exactly what to fix.
</p>

<p align="center">
  <a href="https://legible-a0l.pages.dev"><b>Try it live: legible-a0l.pages.dev</b></a> ·
  <a href="https://legible-a0l.pages.dev/leaderboard">Leaderboard</a> ·
  <a href="https://legible-a0l.pages.dev/methodology">Methodology</a> ·
  <a href="https://youtu.be/3-nToq7fClk">Demo video</a> ·
  <a href="hackathon.md">Build log</a>
</p>

<p align="center">Built for <a href="https://buildbreak.sh">Build Break</a> with Convex, Firecrawl, Anchor Browser and Sentry.</p>

---

## Why

A growing share of visits now come from AI: search agents that cite you, assistants that fetch a page for a user, and browser agents that try to get things done. Most sites were built for people and Googlebot. They block the wrong bots, hide their content behind JavaScript, ship no `llms.txt`, and bury the important pages. Owners have no way to see it.

Legible makes it visible in under a minute, with a score, a grade and a ranked list of fixes.

## What you get

- **A score from 0 to 100 and a grade from A to F**, from 22 weighted checks in five categories: AI access, discoverability, readability, structure and actionability.
- **Fix these first**: the five changes that recover the most points, each with the exact fix.
- **The agent's-eye view**: the text an AI fetcher sees with no JavaScript, next to the rendered page as Markdown.
- **Who robots.txt lets in**: 12 named AI agents, split into search, assistant and training. Blocking training is never penalised.
- **The token tax**: how many tokens an agent burns reading your HTML versus clean Markdown.
- **A live agent test**: an Anchor Browser agent starts on your homepage and tries to find pricing or contact details. You can watch it live while the audit runs. Legible then checks which page is really open in the agent's browser, so a guessed URL never earns credit, and a site that stops it with a security check is reported as blocked.
- **Compare**: put two sites side by side to see who leads in each category, every check that differs, and how to close the gap.
- **A drafted `llms.txt`** built from the pages Legible found, ready to copy or download.
- **A live SVG badge** for your README or footer.
- **Weekly monitoring**: watch a site and Legible re-audits it every Monday, with a score history.
- **A public leaderboard** and a **JSON API** you can call from CI to fail a build when readiness drops.

## How it works

```
             ┌───────────── Convex ──────────────────────────────────────────┐
 Browser ──► │ mutation audits.start ──► scheduler ──► action engine.run     │
 (React,     │   rate limiter component     │            ├ raw fetch (SSRF-safe)
  realtime)  │                              │            ├ Firecrawl scrape + map
     ▲       │ query audits.get ◄── patches step by step ├ Anchor Browser agent
     └───────┤ crons: weekly re-audit, stuck sweeper     └ scoreAudit() → complete
             │ http: /badge, /api/v1/*                                        │
             └────────────────────────────────────────────────────────────────┘
```

1. `audits.start` validates the URL, refuses private and internal addresses, rate-limits per client and per domain, reuses a fresh result when there is one, and schedules the engine.
2. `engine.run` (a Node action) fetches the homepage, `robots.txt`, `llms.txt`, `llms-full.txt`, the sitemap and a Markdown variant in parallel, following redirects by hand and checking every hop resolves to a public address. In parallel it asks Firecrawl to render and map the site, and asks Anchor Browser to complete a navigation-only task, then reads the session's open pages to confirm the answer (`convex/lib/agent.ts`).
3. Every step patches the audit document, so the report page updates live through Convex's realtime queries.
4. `scoreAudit()` is a pure function with full unit tests. Checks that couldn't run are marked skipped and left out of the score.

## Partner stack

| Partner | What Legible uses it for | Where |
| --- | --- | --- |
| **Convex** | Database, realtime queries, mutations, Node actions, scheduler, crons, HTTP API, search index, rate-limiter component | `convex/` |
| **Firecrawl** | Renders JavaScript pages to Markdown and maps every page an agent can reach | `convex/engine.ts` |
| **Anchor Browser** | A live browser agent attempts a real task; its live view streams into the report, and its open pages confirm the result | `convex/engine.ts`, `src/pages/Report.tsx` |
| **Sentry** | Error tracking in the browser and in Convex actions | `src/main.tsx`, `convex/engine.ts` |

## Run it locally

You need Node 20 or newer and a free Convex account.

```bash
npm install
npx convex dev          # first run: sign in, create a project, writes .env.local
npm run dev             # Convex + Vite together, opens http://localhost:5173
```

Optional keys, set on the Convex deployment so the deep checks run:

```bash
npx convex env set FIRECRAWL_API_KEY <your-firecrawl-key>
npx convex env set ANCHORBROWSER_API_KEY <your-anchor-key>
npx convex env set SENTRY_DSN <your-sentry-dsn>
npx convex env set PUBLIC_APP_URL http://localhost:5173
```

Without them, Legible still runs every raw-HTML check and marks the rest as skipped.

## Scripts

| Command | What it does |
| --- | --- |
| `npm run dev` | Convex dev server and Vite together |
| `npm test` | Unit tests for the scoring engine, robots parser, llms.txt tools, URL safety and badge |
| `npm run typecheck` | TypeScript for the app and the Convex functions |
| `npm run build` | Type-check and build the frontend |
| `npm run deploy` | Deploy Convex functions, then build the frontend against production |

## Deploy

Cloudflare Pages: run `npx convex deploy --cmd 'npm run build'` (it sets `VITE_CONVEX_URL` for the build), then `wrangler pages deploy dist --project-name legible --branch main`. `public/_redirects` serves the single-page app and `public/_headers` sets caching.

## API

```bash
# Start an audit
curl -X POST https://exciting-toad-348.convex.site/api/v1/audits \
  -H 'content-type: application/json' -d '{"url":"https://example.com"}'

# Poll it
curl "https://exciting-toad-348.convex.site/api/v1/audits/status?id=<auditId>"

# Latest score for a domain
curl "https://exciting-toad-348.convex.site/api/v1/score?domain=example.com"

# Badge
![AI-ready](https://exciting-toad-348.convex.site/badge?domain=example.com)
```

## Safety

- The browser agent only navigates. Its prompt forbids forms, sign-ins and purchases, and sessions are deleted when the audit ends.
- Raw fetches identify as `LegibleBot/1.0`, cap responses at 3 MB, and refuse private, loopback, link-local and internal hosts on every redirect.
- Audits are rate-limited globally, per client and per domain.

## Project layout

```
convex/            backend: schema, audits, sites, engine, crons, http
convex/lib/        pure logic: html reader, robots, llms.txt, scoring, URL safety, badge
src/               React app: pages, components, styles
tests/             vitest suites
brand/             logo, lockup, social image
hackathon.md       Build Break build log
```

## License

MIT
