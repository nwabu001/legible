import { Link, NavLink, Outlet } from "react-router-dom";
import { Brand, Icon } from "./ui";
import { GITHUB_URL } from "../lib/client";

export function Layout() {
  return (
    <>
      <a href="#main" className="sr-only" style={{ position: "absolute", left: -9999 }}>Skip to content</a>
      <header className="site-header">
        <div className="container">
          <Link to="/" aria-label="Legible home"><Brand /></Link>
          <nav className="nav" aria-label="Main">
            <NavLink to="/leaderboard">Leaderboard</NavLink>
            <NavLink to="/compare">Compare</NavLink>
            <NavLink to="/methodology" className="hide-sm">Methodology</NavLink>
            <NavLink to="/api" className="hide-sm">API &amp; badge</NavLink>
            <a href={GITHUB_URL} target="_blank" rel="noreferrer" aria-label="Source on GitHub" className="hide-sm">{Icon.github}</a>
          </nav>
        </div>
      </header>
      <main id="main">
        <Outlet />
      </main>
      <footer className="site-footer">
        <div className="container">
          <div>
            <Brand />
            <p style={{ margin: "10px 0 0", maxWidth: 380 }}>See your website the way AI agents do, then fix what they can't read.</p>
          </div>
          <div className="built-with">
            <span className="faint">Built with</span>
            <a href="https://www.convex.dev" target="_blank" rel="noreferrer">Convex</a>·
            <a href="https://firecrawl.dev" target="_blank" rel="noreferrer">Firecrawl</a>·
            <a href="https://anchorbrowser.io" target="_blank" rel="noreferrer">Anchor Browser</a>·
            <a href="https://sentry.io" target="_blank" rel="noreferrer">Sentry</a>
          </div>
          <nav aria-label="Footer">
            <Link to="/methodology">Methodology</Link>
            <Link to="/api">API</Link>
            <a href={GITHUB_URL} target="_blank" rel="noreferrer">GitHub</a>
          </nav>
        </div>
      </footer>
    </>
  );
}
