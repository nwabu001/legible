import { useMemo, useState } from "react";
import { useMutation, useQuery } from "convex/react";
import { Link, useNavigate, useParams } from "react-router-dom";
import { api } from "../../convex/_generated/api";
import type { Doc, Id } from "../../convex/_generated/dataModel";
import { Bar, copyText, Favicon, GradePill, Icon, ScoreDial, Sparkline, timeAgo, useToast } from "../components/ui";
import { clientId, convexSiteUrl, errorMessage } from "../lib/client";

type Audit = Doc<"audits"> & { watched: boolean };
type CheckRow = NonNullable<Audit["checks"]>[number];

const VERDICTS: Record<string, string> = {
  A: "Highly legible. Agents read and use this site with ease.",
  B: "Legible, with a few gaps worth closing.",
  C: "Partly legible. Agents get the gist and miss the details.",
  D: "Hard for agents to read. Several fixes would pay off fast.",
  F: "Mostly invisible to AI agents today.",
};

const CATEGORY_ORDER = ["access", "discovery", "readability", "structure", "action"];

function isConvexId(id: string | undefined): id is Id<"audits"> {
  return !!id && /^[a-z0-9]{16,}$/i.test(id);
}

export function Report() {
  const { id } = useParams();
  const valid = isConvexId(id);
  const audit = useQuery(api.audits.get, valid ? { auditId: id } : "skip") as Audit | null | undefined;

  if (!valid || audit === null) {
    return (
      <div className="narrow" style={{ padding: "96px 0" }}>
        <h1 className="display">Report not found.</h1>
        <p className="lede">This audit doesn't exist or has been removed.</p>
        <Link className="btn btn-primary" to="/">Run a new audit</Link>
      </div>
    );
  }
  if (audit === undefined) {
    return (
      <div className="container" style={{ padding: "64px 0" }}>
        <div className="skeleton" style={{ height: 56, width: 360 }} />
        <div className="skeleton" style={{ height: 260, marginTop: 28 }} />
      </div>
    );
  }
  return <ReportView audit={audit} />;
}

function ReportView({ audit }: { audit: Audit }) {
  const [toast, showToast] = useToast();
  const navigate = useNavigate();
  const start = useMutation(api.audits.start);
  const setWatch = useMutation(api.sites.setWatch);
  const history = useQuery(api.audits.history, { domain: audit.domain });
  const done = audit.status === "complete";
  const failed = audit.status === "failed";

  async function rerun() {
    try {
      const { auditId } = await start({ url: audit.url, clientId: clientId(), force: true });
      navigate(`/report/${auditId}`);
    } catch (e) {
      showToast(errorMessage(e));
    }
  }

  async function toggleWatch() {
    try {
      const on = await setWatch({ domain: audit.domain, watched: !audit.watched, clientId: clientId() });
      showToast(on ? "Legible will re-audit this site every Monday." : "Weekly monitoring is off.");
    } catch (e) {
      showToast(errorMessage(e));
    }
  }

  async function share() {
    const ok = await copyText(window.location.href);
    showToast(ok ? "Link copied" : "Copy the address from your browser bar");
  }

  return (
    <div className="container">
      <div className="report-head">
        <div>
          <span className="eyebrow">AI-readiness report</span>
          <h1 style={{ marginTop: 12 }}>
            <Favicon domain={audit.domain} />
            {audit.domain}
          </h1>
          <div className="meta">
            {done && audit.completedAt ? <span>Audited {timeAgo(audit.completedAt)}</span> : null}
            {!done && !failed ? <span className="pulse">Audit in progress</span> : null}
            {failed ? <span className="t-fail">Audit failed</span> : null}
            {audit.title ? <span className="faint" style={{ maxWidth: "min(460px, 100%)", overflow: "hidden", textOverflow: "ellipsis", whiteSpace: "nowrap" }}>{audit.title}</span> : null}
          </div>
        </div>
        <div className="actions">
          <button className="btn btn-sm" onClick={share}>Copy link</button>
          {done ? (
            <button className="btn btn-sm" onClick={toggleWatch} aria-pressed={audit.watched}>
              {audit.watched ? <>{Icon.check} Watching weekly</> : "Watch weekly"}
            </button>
          ) : null}
          {done ? <Link className="btn btn-sm" to={`/compare?a=${encodeURIComponent(audit.domain)}`}>Compare</Link> : null}
          {done || failed ? <button className="btn btn-sm btn-primary" onClick={rerun}>Run again</button> : null}
        </div>
      </div>

      {!done ? <Progress audit={audit} /> : <Results audit={audit} history={history ?? []} onCopy={showToast} />}
      {toast}
    </div>
  );
}

function StepIcon({ status }: { status: string }) {
  if (status === "running") return <span className="spinner" aria-label="Running" />;
  if (status === "done") return <span className="t-pass" aria-label="Done">{Icon.check}</span>;
  if (status === "failed") return <span className="t-fail" aria-label="Failed">{Icon.x}</span>;
  if (status === "skipped") return <span className="t-skip" aria-label="Skipped">{Icon.minus}</span>;
  return <span className="status-dot" style={{ background: "var(--ink-600)", margin: "0 4px" }} aria-label="Waiting" />;
}

function Progress({ audit }: { audit: Audit }) {
  const failed = audit.status === "failed";
  return (
    <div className={audit.agentLiveViewUrl ? "grid grid-live" : "grid"}>
      <div className="card card-pad">
        <div className="card-title">
          <h3>{failed ? "The audit couldn't finish" : "Reading your site like an agent"}</h3>
          {!failed ? <span className="hint">Usually 20 to 90 seconds</span> : null}
        </div>
        {failed ? <p className="t-fail" style={{ marginTop: 0 }}>{audit.error}</p> : null}
        <ol className="progress-list">
          {audit.steps.map((s) => (
            <li key={s.key}>
              <StepIcon status={s.status} />
              <span style={{ color: s.status === "pending" || s.status === "skipped" ? "var(--muted)" : undefined }}>{s.label}</span>
              <span className="detail">{s.detail ?? ""}</span>
            </li>
          ))}
        </ol>
      </div>
      {audit.agentLiveViewUrl ? (
        <div className="card card-pad">
          <div className="card-title">
            <h3>Watch the agent live</h3>
            <span className="hint">Anchor Browser</span>
          </div>
          <iframe className="live-view" src={audit.agentLiveViewUrl} title="Live view of the browser agent" sandbox="allow-scripts allow-same-origin" />
        </div>
      ) : null}
    </div>
  );
}

function fixPriority(c: CheckRow) {
  return c.weight * (1 - c.score);
}

function Results({ audit, history, onCopy }: { audit: Audit; history: { score: number }[]; onCopy: (m: string) => void }) {
  const checks = audit.checks ?? [];
  const stats = audit.stats!;
  const grade = audit.grade ?? "F";
  const score = audit.score ?? 0;
  const fixes = useMemo(
    () => checks.filter((c) => c.status === "fail" || c.status === "warn").sort((a, b) => fixPriority(b) - fixPriority(a)).slice(0, 5),
    [checks],
  );
  const passed = checks.filter((c) => c.status === "pass").length;
  const counted = checks.filter((c) => c.status !== "skip").length;
  const blocked = checks.some((c) => c.id === "reachable" && c.status === "fail");
  const tokenSaving = stats.markdownTokens && stats.htmlTokens > stats.markdownTokens ? Math.round((1 - stats.markdownTokens / stats.htmlTokens) * 100) : null;

  return (
    <div className="grid" style={{ gap: 20 }}>
      <div className="card summary-card">
        <ScoreDial score={score} grade={grade} />
        <div>
          <p className="verdict">{VERDICTS[grade]}</p>
          <div style={{ maxWidth: 620 }}>
            {(audit.categories ?? []).map((c) => (
              <div className="cat-row" key={c.key}>
                <span className="label">{c.label}</span>
                {c.score === null ? <span className="faint" style={{ fontSize: 13 }}>Not measured</span> : <Bar value={c.score} />}
                <span className="val">{c.score ?? "—"}</span>
              </div>
            ))}
          </div>
          <p className="faint" style={{ fontSize: 13, margin: "14px 0 0" }}>
            {passed} of {counted} checks passed
            {!audit.engines.firecrawl || !audit.engines.anchor ? " · some deep checks were skipped on this deployment" : ""}
          </p>
        </div>
      </div>

      <div className="grid grid-4">
        <div className="card card-pad kpi">
          <div className="num">{stats.htmlTokens.toLocaleString()}</div>
          <div className="label">tokens to read the homepage HTML</div>
          <div className="sub">{(stats.htmlBytes / 1024).toFixed(0)} KB of markup</div>
        </div>
        <div className="card card-pad kpi">
          <div className="num">{stats.markdownTokens ? stats.markdownTokens.toLocaleString() : "—"}</div>
          <div className="label">tokens as clean Markdown</div>
          <div className="sub">{tokenSaving !== null ? `${tokenSaving}% less for an agent to read` : stats.markdownTokens ? "rendered by Firecrawl" : "Needs Firecrawl"}</div>
        </div>
        <div className="card card-pad kpi">
          <div className="num">{stats.rawWords.toLocaleString()}</div>
          <div className="label">words visible without JavaScript</div>
          <div className="sub">{stats.renderedWords ? `of ${stats.renderedWords.toLocaleString()} after rendering` : "raw HTML only"}</div>
        </div>
        <div className="card card-pad kpi">
          <div className="num">{stats.pagesDiscovered.toLocaleString()}</div>
          <div className="label">pages an agent can reach</div>
          <div className="sub">{history.length > 1 ? <Sparkline points={history.map((h) => h.score)} width={160} height={28} /> : "first audit of this site"}</div>
        </div>
      </div>

      {audit.agentRun?.verified ? <AgentCard run={audit.agentRun} blocked={blocked} /> : null}

      {fixes.length ? (
        <div className="card card-pad fix-first">
          <div className="card-title">
            <h3>Fix these first</h3>
            <span className="hint">Ordered by how many points each one recovers</span>
          </div>
          <ol>
            {fixes.map((c, i) => (
              <li key={c.id}>
                <span className="n">{String(i + 1).padStart(2, "0")}</span>
                <div>
                  <div style={{ fontWeight: 600 }}>{c.title} <span className={`t-${c.status}`} style={{ fontSize: 12, fontWeight: 500, marginLeft: 6 }}>+{Math.round(c.weight * (1 - c.score) * 10) / 10} pts weight</span></div>
                  <div className="muted" style={{ fontSize: 14, margin: "2px 0 8px" }}>{c.summary}</div>
                  {c.fix ? <div className="fix">{c.fix}</div> : null}
                </div>
              </li>
            ))}
          </ol>
        </div>
      ) : null}

      <div className="grid grid-2">
        <AgentsView audit={audit} />
        <BotsCard audit={audit} />
      </div>

      <AllChecks checks={checks} />

      <div className="grid grid-2">
        <LlmsTxtCard audit={audit} onCopy={onCopy} />
        <BadgeCard audit={audit} onCopy={onCopy} />
      </div>
    </div>
  );
}

/** What the live agent did, once its browser session has ended. */
function AgentCard({ run, blocked }: { run: NonNullable<Audit["agentRun"]>; blocked: boolean }) {
  const found = run.status === "success" && run.found;
  const page = httpUrl(run.url);
  return (
    <div className="card card-pad agent-card">
      <div className="card-title">
        <h3>What the live agent did</h3>
        <span className="hint">Anchor Browser · checked against the page it had open</span>
      </div>
      <p className="agent-goal">
        <span className="faint">Its task</span> Start at the homepage and find pricing, or failing that, how to get in touch or get started.
      </p>
      <div className="agent-outcome">
        <span className={found ? "t-pass" : "t-fail"}>{found ? Icon.check : Icon.x}</span>
        <div>
          <strong>{found ? "It got there" : run.status === "blocked" ? "A security check stopped it" : "It didn't find the page"}</strong>
          {page ? <a className="mono agent-url" href={page} target="_blank" rel="noreferrer nofollow">{page}</a> : null}
          {run.summary ? <p className="muted">{run.summary}</p> : null}
          {run.status === "blocked" ? <p className="muted">The site asked the agent to prove it was human. Legible's agent never tries to get past those checks, so a customer's assistant would be stuck here too.</p> : null}
        </div>
        {run.durationMs ? <span className="agent-time"><b>{Math.round(run.durationMs / 1000)}</b> seconds</span> : null}
      </div>
      {found && blocked ? (
        <p className="fix agent-note">
          This agent drives a full browser, so it got through. Assistants that fetch the page directly were turned away.
        </p>
      ) : null}
    </div>
  );
}

function httpUrl(url: string | undefined): string | null {
  try {
    const u = new URL(url ?? "");
    return u.protocol === "https:" || u.protocol === "http:" ? u.toString() : null;
  } catch {
    return null;
  }
}

function AgentsView({ audit }: { audit: Audit }) {
  const [tab, setTab] = useState<"raw" | "rendered">("raw");
  const hasRendered = !!audit.markdownPreview;
  return (
    <div className="card card-pad">
      <div className="card-title">
        <h3>The agent's-eye view</h3>
        <div className="tabs" role="tablist" aria-label="View">
          <button role="tab" aria-selected={tab === "raw"} onClick={() => setTab("raw")}>No JavaScript</button>
          <button role="tab" aria-selected={tab === "rendered"} onClick={() => setTab("rendered")} disabled={!hasRendered}>Rendered</button>
        </div>
      </div>
      <p className="muted" style={{ fontSize: 13, marginTop: 0 }}>
        {tab === "raw"
          ? "The text an AI assistant gets when it fetches your homepage without running scripts."
          : "The same page after Firecrawl rendered it in a browser, as Markdown."}
      </p>
      <pre className="codebox">{tab === "raw" ? audit.rawTextPreview || "(no visible text)" : audit.markdownPreview}</pre>
    </div>
  );
}

function BotsCard({ audit }: { audit: Audit }) {
  const bots = audit.stats?.aiBots ?? [];
  return (
    <div className="card card-pad">
      <div className="card-title">
        <h3>Who robots.txt lets in</h3>
        <span className="hint">Homepage path /</span>
      </div>
      <table className="bots">
        <thead>
          <tr><th>Agent</th><th>Purpose</th><th style={{ textAlign: "right" }}>Access</th></tr>
        </thead>
        <tbody>
          {bots.map((b) => (
            <tr key={b.token}>
              <td><span className="mono">{b.token}</span> <span className="faint" style={{ fontSize: 12 }}>{b.owner}</span></td>
              <td><span className="kind">{b.kind === "training" ? "Training" : b.kind === "user" ? "Assistant" : "Search"}</span></td>
              <td style={{ textAlign: "right" }} className={b.allowed ? "t-pass" : b.kind === "training" ? "t-skip" : "t-fail"}>
                {b.allowed ? "Allowed" : "Blocked"}
              </td>
            </tr>
          ))}
        </tbody>
      </table>
    </div>
  );
}

function AllChecks({ checks }: { checks: CheckRow[] }) {
  const groups = CATEGORY_ORDER.map((k) => ({ key: k, rows: checks.filter((c) => c.category === k) }));
  const LABEL: Record<string, string> = { access: "AI access", discovery: "Discoverability", readability: "Readability", structure: "Structure", action: "Actionability" };
  return (
    <div className="card card-pad">
      <div className="card-title">
        <h3>Every check</h3>
        <span className="hint">Open a row for the evidence and the fix</span>
      </div>
      <div className="grid grid-2" style={{ gap: "8px 40px" }}>
        {groups.map((g) => (
          <div key={g.key}>
            <div className="eyebrow" style={{ margin: "14px 0 4px" }}>{LABEL[g.key]}</div>
            {g.rows.map((c) => (
              <details className="check" key={c.id}>
                <summary>
                  <span className={`status-dot s-${c.status}`} aria-label={c.status} />
                  <div>
                    <div className="title">{c.title}</div>
                    <div className="sum">{c.summary}</div>
                  </div>
                  <span className="w" title="Weight in the score">×{c.weight}</span>
                </summary>
                <div className="body">
                  {c.fix && c.status !== "pass" ? <div className="fix">{c.fix}</div> : null}
                  {c.evidence?.length ? (
                    <ul className="evidence">{c.evidence.map((e, i) => <li key={i}>{e}</li>)}</ul>
                  ) : null}
                  {!c.fix && !c.evidence?.length ? <span className="faint">Nothing to change.</span> : null}
                </div>
              </details>
            ))}
          </div>
        ))}
      </div>
    </div>
  );
}

function LlmsTxtCard({ audit, onCopy }: { audit: Audit; onCopy: (m: string) => void }) {
  const txt = audit.llmsTxt ?? "";
  function download() {
    const blob = new Blob([txt], { type: "text/markdown;charset=utf-8" });
    const a = document.createElement("a");
    a.href = URL.createObjectURL(blob);
    a.download = "llms.txt";
    a.click();
    URL.revokeObjectURL(a.href);
  }
  return (
    <div className="card card-pad">
      <div className="card-title">
        <h3>Your llms.txt, drafted</h3>
        <div className="actions">
          <button className="btn btn-sm" onClick={async () => onCopy((await copyText(txt)) ? "llms.txt copied" : "Couldn't copy")}>Copy</button>
          <button className="btn btn-sm btn-primary" onClick={download}>Download</button>
        </div>
      </div>
      <p className="muted" style={{ fontSize: 13, marginTop: 0 }}>
        Built from the pages Legible found. Review it, then publish it at <span className="mono">https://{audit.domain}/llms.txt</span>.
      </p>
      <pre className="codebox">{txt}</pre>
    </div>
  );
}

function BadgeCard({ audit, onCopy }: { audit: Audit; onCopy: (m: string) => void }) {
  const badge = `${convexSiteUrl()}/badge?domain=${encodeURIComponent(audit.domain)}`;
  const report = window.location.href;
  const md = `[![AI-ready grade](${badge})](${report})`;
  const html = `<a href="${report}"><img src="${badge}" alt="AI-ready grade by Legible"></a>`;
  return (
    <div className="card card-pad">
      <div className="card-title">
        <h3>Show your grade</h3>
        <span className="hint">Updates with every audit</span>
      </div>
      <div style={{ padding: "18px 0 22px" }}>
        <img src={badge} alt={`AI-ready grade for ${audit.domain}`} height={22} />
      </div>
      <div className="faint" style={{ fontSize: 12, marginBottom: 6 }}>Markdown, for a README</div>
      <pre className="codebox nowrap" style={{ maxHeight: 90 }}>{md}</pre>
      <div className="actions" style={{ margin: "10px 0 18px" }}>
        <button className="btn btn-sm" onClick={async () => onCopy((await copyText(md)) ? "Markdown copied" : "Couldn't copy")}>Copy Markdown</button>
        <button className="btn btn-sm" onClick={async () => onCopy((await copyText(html)) ? "HTML copied" : "Couldn't copy")}>Copy HTML</button>
      </div>
      <div style={{ display: "flex", gap: 12, alignItems: "center" }}>
        <GradePill grade={audit.grade ?? "F"} />
        <span className="muted" style={{ fontSize: 13 }}>
          Want this checked every week? Use <strong>Watch weekly</strong> at the top, or call the <Link to="/api" style={{ textDecoration: "underline" }}>API</Link> from CI.
        </span>
      </div>
    </div>
  );
}
