# Legible

- **Project:** Legible
- **Event:** Build Break
- **What it does:** Audits how well AI agents can reach, read, understand and act on a website, with a 0 to 100 score, a ranked fix list, a drafted llms.txt, a live browser-agent test, a badge, weekly monitoring and a CI API.
- **Live app:** not deployed
- **Repo:** none
- **Frontend:** Cloudflare Pages
- **Convex deployment:** not deployed
- **Components:** @convex-dev/rate-limiter
- **Partner stack:** convex, firecrawl, sentry, anchorbrowser
- **Convex features:** queries, mutations, actions, scheduler, cron jobs, HTTP actions, search index, components, realtime subscriptions
- **Auth:** none
- **AI models:** Anchor Browser agent (perform-web-task)
- **Started:** 2026-12-17
- **Last updated:** 2026-12-17T15:45:00Z

## Partner evidence

- **Convex:** stores audits, sites and totals, streams step-by-step progress to the report through realtime queries, runs the audit engine as a scheduled Node action, re-audits watched sites with a weekly cron, serves the badge and public API as HTTP actions, and rate-limits with the rate-limiter component (`convex/schema.ts`, `convex/audits.ts`, `convex/engine.ts`, `convex/crons.ts`, `convex/http.ts`, `convex/convex.config.ts`)
- **Firecrawl:** renders each audited homepage to Markdown to measure how much content needs JavaScript, and maps the site to count the pages an agent can reach and to draft llms.txt (`convex/engine.ts`, `package.json`)
- **Sentry:** captures frontend errors through an error boundary and backend audit failures from the Convex action (`src/main.tsx`, `convex/engine.ts`, `package.json`)
- **Anchor Browser:** starts a browser session, runs a navigation-only agent task to find pricing or contact details, streams its live view into the report and deletes the session afterwards (`convex/engine.ts`, `src/pages/Report.tsx`)

## Log

### 2026-12-17

- working tree: scoring engine with 22 weighted checks, robots.txt parser (RFC 9309), llms.txt validator and generator, SSRF-safe URL handling, badge renderer, 17 unit tests
- working tree: Convex schema, audit lifecycle, rate limits, Firecrawl and Anchor Browser engine, weekly monitoring cron, public HTTP API and badge
- working tree: React app with home, live report, leaderboard, methodology and API pages, logo and brand system
