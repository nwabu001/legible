import { useState, type FormEvent } from "react";
import { useMutation } from "convex/react";
import { useNavigate } from "react-router-dom";
import { api } from "../../convex/_generated/api";
import { clientId, errorMessage } from "../lib/client";
import { Icon } from "./ui";

const EXAMPLES = ["stripe.com", "vercel.com", "convex.dev", "bbc.co.uk"];

export function UrlForm({ autoFocus = false, examples = true }: { autoFocus?: boolean; examples?: boolean }) {
  const [url, setUrl] = useState("");
  const [busy, setBusy] = useState(false);
  const [error, setError] = useState<string | null>(null);
  const start = useMutation(api.audits.start);
  const navigate = useNavigate();

  async function run(target: string) {
    if (!target.trim()) {
      setError("Enter a website address, like example.com.");
      return;
    }
    setBusy(true);
    setError(null);
    try {
      const { auditId } = await start({ url: target, clientId: clientId() });
      navigate(`/report/${auditId}`);
    } catch (e) {
      setError(errorMessage(e));
      setBusy(false);
    }
  }

  function onSubmit(e: FormEvent) {
    e.preventDefault();
    void run(url);
  }

  return (
    <div>
      <form className="url-form" onSubmit={onSubmit} role="search" aria-label="Audit a website">
        <label className="field">
          <span aria-hidden="true">https://</span>
          <input
            value={url}
            onChange={(e) => setUrl(e.target.value)}
            placeholder="yourcompany.com"
            aria-label="Website address"
            autoFocus={autoFocus}
            inputMode="url"
            autoCapitalize="off"
            autoCorrect="off"
            spellCheck={false}
          />
        </label>
        <button className="btn btn-primary" disabled={busy} type="submit">
          {busy ? <span className="spinner" /> : null}
          {busy ? "Starting…" : <>Run free audit {Icon.arrow}</>}
        </button>
      </form>
      {error ? <div className="form-error" role="alert">{error}</div> : null}
      {examples ? (
        <div className="try">
          <span>Try</span>
          {EXAMPLES.map((d) => (
            <button key={d} type="button" className="chip" onClick={() => { setUrl(d); void run(d); }} disabled={busy}>
              {d}
            </button>
          ))}
        </div>
      ) : null}
    </div>
  );
}
