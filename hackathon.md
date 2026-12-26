# Hackathon log

- **Project:** Legible
- **Event:** Build Break
- **What it does:** Audits how well AI agents can reach, read, understand and act on a website, with a 0 to 100 score, a ranked fix list, a drafted llms.txt, a live browser-agent test, side-by-side comparison, a badge, weekly monitoring and a CI API.
- **Live app:** https://legible-a0l.pages.dev
- **Repo:** https://github.com/nwabu001/legible
- **Frontend:** Other
- **Convex deployment:** https://exciting-toad-348.convex.cloud
- **Components:** @convex-dev/rate-limiter
- **Partner stack:** convex, firecrawl, sentry, anchorbrowser
- **Convex features:** schema, indexes, full-text search, queries, mutations, actions, scheduled functions, crons, HTTP actions, realtime queries, registered component
- **Auth:** none
- **AI models:** none
- **Started:** 2026-12-18T15:15:36Z
- **Last updated:** 2026-12-25T23:50:09Z

## Partner evidence

- **Convex:** stores audits, sites and totals, streams step-by-step progress to the report through realtime queries, runs the audit engine as a scheduled Node action, re-audits watched sites with a weekly cron, serves the badge and public API as HTTP actions, and rate-limits with the rate-limiter component (`convex/schema.ts`, `convex/audits.ts`, `convex/engine.ts`, `convex/crons.ts`, `convex/http.ts`, `convex/convex.config.ts`)
- **Firecrawl:** renders each audited homepage to Markdown to measure how much content needs JavaScript, and maps the site to count the pages an agent can reach and to draft llms.txt (`convex/engine.ts`, `package.json`)
- **Sentry:** captures frontend errors through an error boundary and backend audit failures from the Convex action (`src/main.tsx`, `convex/engine.ts`, `package.json`)
- **Anchor Browser:** starts a browser session, runs a navigation-only agent task to find pricing or contact details, streams its live view into the report, reads the session's open pages to confirm the agent's answer and ends the session afterwards (`convex/engine.ts`, `convex/lib/agent.ts`, `src/pages/Report.tsx`)

## Log

### 2026-12-18 - 4f0b759
First version. A scoring engine with 22 weighted checks across access, discoverability, readability, structure and actionability, an RFC 9309 robots.txt parser, an llms.txt validator and generator, SSRF-safe URL handling, a badge renderer and 17 unit tests (`convex/lib/`, `tests/audit.test.ts`). Convex schema with indexes and a domain search index, the audit lifecycle with rate limits, the Firecrawl and Anchor Browser engine, a weekly monitoring cron and the public HTTP API and badge (`convex/schema.ts`, `convex/audits.ts`, `convex/engine.ts`, `convex/crons.ts`, `convex/http.ts`). React app with home, live report, leaderboard, methodology and API pages, plus the logo and brand system (`src/`, `brand/`). Hosting set up for Cloudflare Pages (`public/_redirects`, `public/_headers`).

### 2026-12-18 - defdc58
Ran the first real audits against a Convex deployment. Fetch, policy files and both Firecrawl steps worked on convex.dev, stripe.com and linear.app. The Anchor Browser step returned 402 (no credits), which exposed a scoring bug: a failure on Anchor's side cost the audited site 6 points. Service-side failures (no credits, auth, rate limit, outage, timeout) are now skipped rather than scored, and the report shows Anchor's reason. Added a test for it, 18 tests in all (`convex/engine.ts`, `convex/lib/audit.ts`, `tests/audit.test.ts`). Deployed Convex to production and the frontend to Cloudflare Pages, then seeded the leaderboard with 18 public sites.

### 2026-12-18 - 89a289f
Recorded and published the demo video (https://youtu.be/3-nToq7fClk): a live audit of paystack.com on the production app, captured from headless Chrome, with narration and captions. Submitted Legible to Build Break Week 1. The Anchor Browser agent step is wired up but skipped on production until the account has credits (`convex/engine.ts`).

### 2026-12-19 - d19568d
Turned on Sentry for the live website. Until now only the Convex backend reported errors, because the site had been built without a DSN. Rebuilt and redeployed, then confirmed both paths with test errors: a failed audit from the Convex action and a browser error from the live leaderboard page both arrived in Sentry (`src/main.tsx`, `convex/engine.ts`).

### 2026-12-25 - 1a088d6, 43519a5
Week 2. The live Anchor Browser agent now runs on production, using the Build Break participant credits. Watching it work exposed a flaw: on paystack.com the live view showed the agent held at a security check while its answer claimed it had found the pricing page. Legible now reads the session's open pages after each run and only credits a page that is really open, reports a security check as "blocked" with its own fix, and skips the check when the browser can't be read. The agent is told never to try to get past a security check (`convex/lib/agent.ts`, `convex/engine.ts`, `convex/lib/audit.ts`). The report has a new card showing what the agent did, stored on the audit (`convex/schema.ts`, `src/pages/Report.tsx`). Added a Compare page that puts two sites side by side (`src/pages/Compare.tsx`, `convex/lib/compare.ts`, `convex/audits.ts`). Fixed the report page overflowing on phones and the cramped live view layout (`src/styles.css`). Audits now wait out Anchor Browser's session rate limit instead of skipping the agent. Seven new tests, 25 in all (`tests/audit.test.ts`). Published a new demo video (https://youtu.be/hE3JYo7foTQ): a live audit of convex.dev with the agent on screen, a site that stops it, and the Compare page.
