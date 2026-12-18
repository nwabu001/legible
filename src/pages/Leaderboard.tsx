import { useState } from "react";
import { useQuery } from "convex/react";
import { Link } from "react-router-dom";
import { api } from "../../convex/_generated/api";
import { Favicon, GradePill, timeAgo } from "../components/ui";
import { UrlForm } from "../components/UrlForm";

export function Leaderboard() {
  const [q, setQ] = useState("");
  const board = useQuery(api.sites.leaderboard, { limit: 100 });
  const found = useQuery(api.sites.search, q.trim() ? { q } : "skip");
  const rows = q.trim() ? found : board;

  return (
    <div className="container section">
      <div className="section-head">
        <span className="eyebrow">Leaderboard</span>
        <h1 className="display">The most legible sites on the web.</h1>
        <p className="lede">Every public audit lands here. Scores update each time a site is audited again, and watched sites are re-checked every Monday.</p>
      </div>

      <div style={{ margin: "28px 0 18px" }}>
        <input
          className="search"
          type="search"
          placeholder="Find a domain"
          value={q}
          onChange={(e) => setQ(e.target.value)}
          aria-label="Find a domain"
        />
      </div>

      {rows === undefined ? (
        <div className="skeleton" style={{ height: 320 }} />
      ) : rows.length === 0 ? (
        <div className="card empty">
          <p>{q.trim() ? `No audits for "${q.trim()}" yet.` : "No audits yet. Be the first."}</p>
          <div className="narrow"><UrlForm examples={false} /></div>
        </div>
      ) : (
        <div className="card">
          <table className="board">
            <thead>
              <tr>
                <th style={{ width: 56 }}>#</th>
                <th>Site</th>
                <th style={{ width: 90 }}>Grade</th>
                <th style={{ width: 90, textAlign: "right" }}>Score</th>
                <th style={{ width: 140, textAlign: "right" }}>Audited</th>
              </tr>
            </thead>
            <tbody>
              {rows.map((r, i) => (
                <tr key={r.domain}>
                  <td className="faint mono">{q.trim() ? "" : i + 1}</td>
                  <td>
                    <Link to={`/report/${r.auditId}`} className="site-link">
                      <Favicon domain={r.domain} />
                      <span>
                        <strong>{r.domain}</strong>
                        {r.title ? <span className="faint" style={{ display: "block", fontSize: 12 }}>{r.title}</span> : null}
                      </span>
                    </Link>
                  </td>
                  <td><GradePill grade={r.grade} /></td>
                  <td className="mono" style={{ textAlign: "right" }}>{r.score}</td>
                  <td className="faint" style={{ textAlign: "right" }}>{timeAgo(r.lastAuditedAt)}</td>
                </tr>
              ))}
            </tbody>
          </table>
        </div>
      )}
    </div>
  );
}
