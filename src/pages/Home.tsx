import { useQuery } from "convex/react";
import { Link } from "react-router-dom";
import { api } from "../../convex/_generated/api";
import { UrlForm } from "../components/UrlForm";
import { Favicon, GradePill, Icon, timeAgo } from "../components/ui";

const CATEGORIES = [
  { icon: Icon.shield, title: "AI access", body: "Which AI search and assistant agents your robots.txt lets in, and which it quietly turns away." },
  { icon: Icon.compass, title: "Discoverability", body: "llms.txt, sitemaps and Markdown on request, so agents find your key pages without guessing." },
  { icon: Icon.eye, title: "Readability", body: "How much of your page exists before JavaScript runs, and what it costs an agent in tokens to read." },
  { icon: Icon.layers, title: "Structure", body: "Headings, landmarks and schema.org data that tell an agent what each thing on the page is." },
  { icon: Icon.cursor, title: "Actionability", body: "A real browser agent tries to find your pricing or contact page, the way an assistant would for a customer." },
];

function MockReport() {
  const rows: [string, string, string][] = [
    ["llms.txt published", "fail", "Missing"],
    ["ChatGPT-User, Claude-User allowed", "pass", "Allowed"],
    ["Content visible without JavaScript", "warn", "41%"],
    ["Structured data (JSON-LD)", "pass", "Organization"],
    ["Live agent found pricing", "pass", "3 steps"],
  ];
  return (
    <div className="card mock-report" aria-hidden="true">
      <div style={{ display: "flex", alignItems: "center", justifyContent: "space-between", marginBottom: 14 }}>
        <div>
          <div className="faint mono" style={{ fontSize: 12 }}>legible.report / acme.com</div>
          <div style={{ fontFamily: "var(--serif)", fontSize: 30, lineHeight: 1.1, marginTop: 6 }}>Mostly legible.</div>
        </div>
        <div style={{ textAlign: "right" }}>
          <div style={{ fontFamily: "var(--serif)", fontSize: 46, lineHeight: 1 }}>78</div>
          <GradePill grade="C" />
        </div>
      </div>
      {rows.map(([t, s, v]) => (
        <div className="row" key={t}>
          <span style={{ display: "flex", gap: 10, alignItems: "center" }}>
            <span className={`status-dot s-${s}`} /> {t}
          </span>
          <span className={`mono t-${s}`} style={{ fontSize: 12 }}>{v}</span>
        </div>
      ))}
    </div>
  );
}

export function Home() {
  const totals = useQuery(api.sites.totals);
  const recent = useQuery(api.audits.recent);

  return (
    <>
      <section className="container hero">
        <div>
          <span className="eyebrow">The audit for the agentic web</span>
          <h1 className="display">
            See your website the way <em className="ital">AI agents</em> do.
          </h1>
          <p className="lede">
            ChatGPT, Claude and Perplexity now visit your site for your customers. Legible fetches it the way they do,
            sends a live browser agent through it, and tells you exactly what to fix, with an llms.txt ready to publish.
          </p>
          <UrlForm autoFocus />
        </div>
        <div className="hero-art">
          <MockReport />
        </div>
      </section>

      <section className="container">
        <div className="stats-strip" aria-label="Live totals">
          <div>
            <div className="num">{totals ? totals.audits.toLocaleString() : "—"}</div>
            <div className="label">sites audited</div>
          </div>
          <div>
            <div className="num">{totals?.averageScore ?? "—"}</div>
            <div className="label">average score out of 100</div>
          </div>
          <div>
            <div className="num">{totals?.llmsTxtMissingPct != null ? `${totals.llmsTxtMissingPct}%` : "—"}</div>
            <div className="label">have no llms.txt</div>
          </div>
          <div>
            <div className="num">{totals?.answerBotsBlockedPct != null ? `${totals.answerBotsBlockedPct}%` : "—"}</div>
            <div className="label">block some AI assistants</div>
          </div>
        </div>
      </section>

      <section className="container section">
        <div className="section-head">
          <div>
            <span className="eyebrow">What Legible checks</span>
            <h2 className="display" style={{ marginTop: 12 }}>22 checks, five questions.</h2>
            <p>Every check explains what it found, why an agent cares, and the exact change that fixes it.</p>
          </div>
          <Link className="btn" to="/methodology">How scoring works</Link>
        </div>
        <div className="grid grid-5">
          {CATEGORIES.map((c) => (
            <div className="card feature" key={c.title}>
              <div className="icon">{c.icon}</div>
              <h3>{c.title}</h3>
              <p>{c.body}</p>
            </div>
          ))}
        </div>
      </section>

      <section className="container section steps-how">
        <div className="section-head">
          <div>
            <span className="eyebrow">How it works</span>
            <h2 className="display" style={{ marginTop: 12 }}>Three views of your site, side by side.</h2>
          </div>
        </div>
        <div className="grid grid-3">
          <div className="card how">
            <h3>The raw fetch</h3>
            <p>We request your homepage, robots.txt, llms.txt and sitemap exactly as an AI assistant does, with no JavaScript.</p>
            <span className="partner-tag">Convex actions, live progress</span>
          </div>
          <div className="card how">
            <h3>The rendered page</h3>
            <p>Firecrawl renders the page in a real browser and maps the site, so we can measure what agents miss and what they find.</p>
            <span className="partner-tag">Firecrawl scrape and map</span>
          </div>
          <div className="card how">
            <h3>The live agent</h3>
            <p>An Anchor Browser agent tries to find your pricing or contact page. You can watch it work in the report.</p>
            <span className="partner-tag">Anchor Browser agent</span>
          </div>
        </div>
      </section>

      <section className="container section">
        <div className="section-head">
          <div>
            <span className="eyebrow">Live</span>
            <h2 className="display" style={{ marginTop: 12 }}>Recently audited</h2>
          </div>
          <Link className="btn" to="/leaderboard">Full leaderboard</Link>
        </div>
        {recent === undefined ? (
          <div className="grid grid-4">{[0, 1, 2, 3].map((i) => <div key={i} className="skeleton" style={{ height: 76 }} />)}</div>
        ) : recent.length === 0 ? (
          <div className="card empty">No audits yet. Be the first: run one above.</div>
        ) : (
          <div className="grid grid-4">
            {recent.map((r) => (
              <Link key={r.id} to={`/report/${r.id}`} className="card card-pad" style={{ display: "flex", justifyContent: "space-between", alignItems: "center", padding: 18 }}>
                <div style={{ minWidth: 0 }}>
                  <div style={{ fontWeight: 600, overflow: "hidden", textOverflow: "ellipsis", whiteSpace: "nowrap" }}>
                    <Favicon domain={r.domain} />
                    {r.domain}
                  </div>
                  <div className="faint" style={{ fontSize: 12, marginTop: 4 }}>{timeAgo(r.at)}</div>
                </div>
                <div style={{ display: "flex", gap: 10, alignItems: "center" }}>
                  <span style={{ fontVariantNumeric: "tabular-nums", fontWeight: 600 }}>{r.score}</span>
                  <GradePill grade={r.grade} />
                </div>
              </Link>
            ))}
          </div>
        )}
      </section>

      <section className="container section">
        <div className="card" style={{ padding: "48px 40px", display: "grid", gridTemplateColumns: "1.2fr 1fr", gap: 40, alignItems: "center" }}>
          <div>
            <span className="eyebrow">For teams</span>
            <h2 className="display" style={{ marginTop: 12 }}>Keep it legible after launch.</h2>
            <p className="lede" style={{ marginTop: 14 }}>
              Turn on weekly monitoring for any audited site, embed a live grade badge in your README, or fail a CI build when
              your agent score drops.
            </p>
            <div className="actions" style={{ marginTop: 22 }}>
              <Link className="btn btn-primary" to="/api">See the API</Link>
              <Link className="btn" to="/methodology">Read the method</Link>
            </div>
          </div>
          <pre className="codebox nowrap" aria-label="Example API call">{`curl -X POST $LEGIBLE/api/v1/audits \\
  -H 'Content-Type: application/json' \\
  -d '{"url":"yourcompany.com"}'

{
  "auditId": "k57…",
  "status": ".../api/v1/audits/status?id=k57…",
  "report": "https://legible…/report/k57…"
}`}</pre>
        </div>
      </section>
    </>
  );
}
