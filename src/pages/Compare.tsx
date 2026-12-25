import { useEffect, useMemo, useState, type FormEvent } from "react";
import { useMutation, useQuery } from "convex/react";
import { Link, useSearchParams } from "react-router-dom";
import type { FunctionReturnType } from "convex/server";
import { api } from "../../convex/_generated/api";
import { compareChecks, type CheckGap } from "../../convex/lib/compare";
import { normalizeSiteUrl } from "../../convex/lib/url";
import { Favicon, GradePill, Icon, timeAgo } from "../components/ui";
import { clientId, errorMessage } from "../lib/client";

type Latest = FunctionReturnType<typeof api.audits.latestForDomain>;
type Done = NonNullable<Latest["done"]>;

const PAIRS: [string, string][] = [["linear.app", "notion.so"], ["stripe.com", "paystack.com"]];

function domainOf(input: string | null): string | null {
  try {
    return normalizeSiteUrl(input ?? "").domain;
  } catch {
    return null;
  }
}

export function Compare() {
  const [params, setParams] = useSearchParams();
  const a = domainOf(params.get("a"));
  const b = domainOf(params.get("b"));
  const both = !!a && !!b && a !== b;

  return (
    <div className="container section compare">
      <span className="eyebrow">Compare</span>
      <h1 className="display" style={{ marginTop: 12 }}>Who do agents read better?</h1>
      <p className="lede">Put your site next to a competitor's. See which checks each one wins, and what would close the gap.</p>
      <PairForm key={`${a}|${b}`} a={a ?? ""} b={b ?? ""} onSubmit={(x, y) => setParams({ a: x, b: y })} />
      {both ? <Pair a={a} b={b} /> : (
        <div className="try">
          <span>Try</span>
          {PAIRS.map(([x, y]) => (
            <button key={x} type="button" className="chip" onClick={() => setParams({ a: x, b: y })}>{x} vs {y}</button>
          ))}
        </div>
      )}
    </div>
  );
}

function PairForm({ a, b, onSubmit }: { a: string; b: string; onSubmit: (a: string, b: string) => void }) {
  const [left, setLeft] = useState(a);
  const [right, setRight] = useState(b);
  const [error, setError] = useState<string | null>(null);

  function submit(e: FormEvent) {
    e.preventDefault();
    try {
      const x = normalizeSiteUrl(left).domain;
      const y = normalizeSiteUrl(right).domain;
      if (x === y) return setError("Enter two different sites.");
      setError(null);
      onSubmit(x, y);
    } catch (err) {
      setError(err instanceof Error ? err.message : "Enter two website addresses.");
    }
  }

  const field = (label: string, value: string, set: (v: string) => void, placeholder: string) => (
    <label className="field">
      <input value={value} onChange={(e) => set(e.target.value)} placeholder={placeholder} aria-label={label}
        inputMode="url" autoCapitalize="off" autoCorrect="off" spellCheck={false} />
    </label>
  );

  return (
    <>
      <form className="url-form pair-form" onSubmit={submit} aria-label="Compare two websites">
        {field("Your website", left, setLeft, "yourcompany.com")}
        <span className="vs" aria-hidden="true">vs</span>
        {field("Website to compare with", right, setRight, "competitor.com")}
        <button className="btn btn-primary" type="submit">Compare</button>
      </form>
      {error ? <div className="form-error" role="alert">{error}</div> : null}
    </>
  );
}

function Pair({ a, b }: { a: string; b: string }) {
  const left = useQuery(api.audits.latestForDomain, { domain: a });
  const right = useQuery(api.audits.latestForDomain, { domain: b });
  if (left === undefined || right === undefined) return <div className="skeleton" style={{ height: 260, marginTop: 28 }} />;
  return (
    <div className="grid" style={{ gap: 20, marginTop: 28 }}>
      <div className="grid grid-2">
        <Side domain={a} latest={left} />
        <Side domain={b} latest={right} />
      </div>
      {left.done && right.done ? <Versus a={a} b={b} left={left.done} right={right.done} /> : null}
    </div>
  );
}

function Side({ domain, latest }: { domain: string; latest: Latest }) {
  const start = useMutation(api.audits.start);
  const [busy, setBusy] = useState(false);
  const [error, setError] = useState<string | null>(null);
  const { done, active } = latest;
  useEffect(() => { if (active || done) setBusy(false); }, [active, done]);

  async function run() {
    setBusy(true);
    setError(null);
    try {
      await start({ url: domain, clientId: clientId() });
    } catch (e) {
      setError(errorMessage(e));
      setBusy(false);
    }
  }

  return (
    <div className="card card-pad side">
      <div className="side-name"><Favicon domain={domain} />{domain}</div>
      {done ? (
        <>
          <div className="side-score"><span className="num">{done.score}</span><GradePill grade={done.grade} /></div>
          <div className="muted side-meta">Audited {timeAgo(done.at)} · <Link to={`/report/${done.id}`}>Full report</Link></div>
        </>
      ) : active ? (
        <div className="side-wait" role="status"><span className="spinner" /> {active.step ?? "Starting the audit"}</div>
      ) : (
        <div>
          <p className="muted" style={{ margin: "14px 0" }}>Not audited yet. It usually takes 20 to 90 seconds.</p>
          <button className="btn btn-primary" onClick={run} disabled={busy}>{busy ? "Starting…" : "Audit this site"}</button>
        </div>
      )}
      {error ? <div className="form-error" role="alert">{error}</div> : null}
    </div>
  );
}

function Versus({ a, b, left, right }: { a: string; b: string; left: Done; right: Done }) {
  const cmp = useMemo(() => compareChecks(left.checks, right.checks), [left, right]);
  const diff = left.score - right.score;
  const gaps = cmp.leftAhead.length + cmp.rightAhead.length;
  return (
    <>
      <div className="card card-pad">
        <p className="verdict" style={{ margin: "0 0 14px" }}>
          {diff === 0 ? "A dead heat overall." : `${diff > 0 ? a : b} is ${Math.abs(diff)} ${Math.abs(diff) === 1 ? "point" : "points"} ahead.`}
        </p>
        {left.categories.map((c) => {
          const r = right.categories.find((x) => x.key === c.key);
          return (
            <div className="duel" key={c.key}>
              <DuelBar value={c.score} win={(c.score ?? -1) > (r?.score ?? -1)} flip />
              <span className="label">{c.label}</span>
              <DuelBar value={r?.score ?? null} win={(r?.score ?? -1) > (c.score ?? -1)} />
            </div>
          );
        })}
        <p className="faint" style={{ fontSize: 13, margin: "14px 0 0" }}>
          {gaps} {gaps === 1 ? "check differs" : "checks differ"}, {cmp.tied} {cmp.tied === 1 ? "is" : "are"} level
          {cmp.notCompared ? `, ${cmp.notCompared} ran on only one site and ${cmp.notCompared === 1 ? "isn't" : "aren't"} compared` : ""}.
        </p>
      </div>
      <div className="grid grid-2">
        <Gaps winner={a} loser={b} gaps={cmp.leftAhead} />
        <Gaps winner={b} loser={a} gaps={cmp.rightAhead} />
      </div>
    </>
  );
}

function DuelBar({ value, win, flip }: { value: number | null; win: boolean; flip?: boolean }) {
  return (
    <div className={`duel-side${flip ? " flip" : ""}${win ? " win" : ""}`}>
      <span className="val">{value ?? "—"}</span>
      <div className="bar" aria-hidden="true"><span style={{ width: `${value ?? 0}%` }} /></div>
    </div>
  );
}

function Gaps({ winner, loser, gaps }: { winner: string; loser: string; gaps: CheckGap[] }) {
  return (
    <div className="card card-pad gaps">
      <div className="card-title"><h3>Where {winner} wins</h3><span className="hint">{gaps.length} {gaps.length === 1 ? "check" : "checks"}</span></div>
      {gaps.length === 0 ? <p className="muted" style={{ margin: 0 }}>Nothing here. {loser} matches or beats it on every check.</p> : (
        <ul>
          {gaps.map((g) => (
            <li key={g.id}>
              <span className="t-pass">{Icon.check}</span>
              <div>
                <div className="gap-title">{g.title}<span className="mono faint">+{g.points} pts weight</span></div>
                <div className="muted">{loser}: {g.behind.summary}</div>
                {g.behind.fix ? <details><summary>How {loser} closes this gap</summary><div className="fix">{g.behind.fix}</div></details> : null}
              </div>
            </li>
          ))}
        </ul>
      )}
    </div>
  );
}
