import { Link } from "react-router-dom";

export function NotFound() {
  return (
    <div className="narrow" style={{ padding: "120px 0", textAlign: "center" }}>
      <span className="eyebrow">404</span>
      <h1 className="display" style={{ marginTop: 12 }}>This page isn't legible.</h1>
      <p className="lede">Not to agents, and not to people either. It doesn't exist.</p>
      <Link className="btn btn-primary" to="/">Back to Legible</Link>
    </div>
  );
}
