import { Link } from "react-router-dom";
import { convexSiteUrl } from "../lib/client";

export function ApiDocs() {
  const base = convexSiteUrl();
  const ci = `# .github/workflows/legible.yml
name: AI-readiness
on:
  push: { branches: [main] }
jobs:
  legible:
    runs-on: ubuntu-latest
    steps:
      - name: Audit with Legible
        run: |
          ID=$(curl -s -X POST ${base}/api/v1/audits \\
            -H 'content-type: application/json' \\
            -d '{"url":"https://example.com"}' | jq -r .auditId)
          for i in $(seq 1 40); do
            R=$(curl -s "${base}/api/v1/audits/status?id=$ID")
            [ "$(echo $R | jq -r .status)" = "complete" ] && break
            sleep 5
          done
          SCORE=$(echo $R | jq -r .score)
          echo "Legible score: $SCORE"
          [ "$SCORE" -ge 65 ] || { echo "Below the C threshold"; exit 1; }`;

  return (
    <div className="container section">
      <div className="section-head">
        <span className="eyebrow">API & badge</span>
        <h1 className="display">Put AI-readiness in your pipeline.</h1>
        <p className="lede">A free, open JSON API and an SVG badge. No key needed. Requests are rate-limited per client and per domain.</p>
      </div>

      <div className="grid grid-2" style={{ marginTop: 36, alignItems: "start" }}>
        <div className="card card-pad">
          <div className="endpoint"><span className="verb">POST</span><span className="mono">/api/v1/audits</span></div>
          <p className="muted">Start an audit. Returns 202 with an audit id. A recent result for the same domain is reused for 15 minutes.</p>
          <pre className="codebox">{`curl -X POST ${base}/api/v1/audits \\
  -H 'content-type: application/json' \\
  -d '{"url":"https://example.com"}'

{ "auditId": "j57…", "reused": false,
  "statusUrl": "…/api/v1/audits/status?id=j57…",
  "report": "https://…/report/j57…" }`}</pre>

          <div className="endpoint"><span className="verb">GET</span><span className="mono">/api/v1/audits/status?id=</span></div>
          <p className="muted">Poll an audit. Status moves from queued to running to complete or failed. When complete you get the score, grade, category scores and the failing checks with their fixes.</p>

          <div className="endpoint"><span className="verb">GET</span><span className="mono">/api/v1/score?domain=</span></div>
          <p className="muted">The latest score for a domain, or 404 if it has never been audited.</p>
          <pre className="codebox">{`curl "${base}/api/v1/score?domain=example.com"

{ "domain": "example.com", "audited": true, "score": 82,
  "grade": "B", "auditedAt": "2026-12-17T09:00:00.000Z",
  "report": "https://…" }`}</pre>
        </div>

        <div className="grid" style={{ gap: 20 }}>
          <div className="card card-pad">
            <div className="endpoint" style={{ marginTop: 0 }}><span className="verb">GET</span><span className="mono">/badge?domain=</span></div>
            <p className="muted">An SVG badge with the live grade, cached for an hour. Add it to a README or a footer.</p>
            <div style={{ padding: "6px 0 16px" }}>
              <img src={`${base}/badge?domain=convex.dev`} alt="Example AI-ready badge" height={22} />
            </div>
            <pre className="codebox nowrap">{`[![AI-ready](${base}/badge?domain=example.com)](https://legible.example/)`}</pre>
          </div>
          <div className="card card-pad">
            <h3>Fail the build when readiness drops</h3>
            <p className="muted">A GitHub Actions step that starts an audit, waits for it and fails below a C.</p>
            <pre className="codebox">{ci}</pre>
          </div>
        </div>
      </div>

      <p className="muted" style={{ marginTop: 40 }}>
        Scores follow the <Link to="/methodology" style={{ textDecoration: "underline" }}>methodology</Link>. Every endpoint sends CORS headers, so you can call it from a browser too.
      </p>
    </div>
  );
}
