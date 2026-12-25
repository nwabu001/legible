import { Link } from "react-router-dom";

type Row = { title: string; weight: number; why: string; needs?: string };

const CATEGORIES: { key: string; label: string; intro: string; rows: Row[] }[] = [
  {
    key: "access",
    label: "AI access",
    intro: "Can AI agents reach the site at all, and does robots.txt let them in?",
    rows: [
      { title: "Homepage reachable", weight: 3, why: "The page answers 200 over HTTPS within a reasonable time." },
      { title: "AI search and assistant agents allowed", weight: 4, why: "OAI-SearchBot, ChatGPT-User, Claude-SearchBot, Claude-User, PerplexityBot and Perplexity-User may fetch /. These are the agents that cite and link you." },
      { title: "Training crawler policy is explicit", weight: 1, why: "You've made a deliberate choice about GPTBot, ClaudeBot, Google-Extended and friends. Blocking training is never penalised." },
      { title: "robots.txt present", weight: 1, why: "A parseable robots.txt exists, read with RFC 9309 rules." },
    ],
  },
  {
    key: "discovery",
    label: "Discoverability",
    intro: "Can an agent find the pages that matter without guessing?",
    rows: [
      { title: "llms.txt published", weight: 5, why: "A valid /llms.txt with an H1, a summary and linked sections. Legible drafts one for you." },
      { title: "llms-full.txt for deep reading", weight: 1, why: "An optional single-file version of your docs." },
      { title: "XML sitemap", weight: 2, why: "Listed in robots.txt or at /sitemap.xml." },
      { title: "Markdown on request", weight: 2, why: "The server returns Markdown when asked with Accept: text/markdown." },
      { title: "Pages reachable by agents", weight: 2, why: "How many pages Firecrawl can map from the homepage.", needs: "Firecrawl" },
    ],
  },
  {
    key: "readability",
    label: "Readability",
    intro: "When an agent reads a page, does it get the content or a wall of markup?",
    rows: [
      { title: "Content visible without JavaScript", weight: 6, why: "Most AI fetchers don't run scripts. We compare the words in raw HTML with the words after Firecrawl renders the page." },
      { title: "Signal-to-markup ratio", weight: 3, why: "How much of the HTML is words a reader would see." },
      { title: "Lean HTML", weight: 2, why: "Under 300 KB reads cheaply. Over 1 MB burns an agent's context window." },
      { title: "Title and description", weight: 2, why: "A clear <title> and meta description." },
      { title: "Language declared", weight: 1, why: "<html lang> is set." },
    ],
  },
  {
    key: "structure",
    label: "Structure",
    intro: "Can an agent tell what the page is and how it's organised?",
    rows: [
      { title: "Heading outline", weight: 3, why: "One H1 and a sensible run of H2s and H3s." },
      { title: "Semantic landmarks", weight: 2, why: "<main>, <nav>, <header> and <footer> mark the regions." },
      { title: "Structured data (JSON-LD)", weight: 4, why: "schema.org types such as Organization, Product or FAQPage." },
      { title: "Open Graph and canonical URL", weight: 2, why: "og:title, og:description and a canonical link." },
      { title: "Images described", weight: 2, why: "Share of content images with alt text." },
    ],
  },
  {
    key: "action",
    label: "Actionability",
    intro: "Can an agent actually do something useful here?",
    rows: [
      { title: "Descriptive links", weight: 3, why: "Few links that say only \"click here\" or \"learn more\"." },
      { title: "Labelled controls", weight: 3, why: "Buttons and inputs have names an agent can read." },
      { title: "A live agent completed a task", weight: 6, why: "An Anchor Browser agent starts on your homepage and tries to find pricing or a way to contact you, by navigation only. It never fills forms, signs in or tries to get past a security check. A pass needs the page it names to be the one open in its browser.", needs: "Anchor Browser" },
    ],
  },
];

const FAQ = [
  ["Does Legible change anything on my site?", "No. It reads public pages the way an agent would. The browser agent only navigates: it never submits forms, signs in or buys anything."],
  ["Why isn't blocking AI training penalised?", "Whether your content trains models is a business decision. Legible only cares that the agents which answer questions and cite sources can read you."],
  ["Why did my score change between audits?", "Sites change, and rendered checks depend on what the page served at that moment. Watch a site to see the trend each week."],
  ["Some checks say \"skipped\". Why?", "Deep checks need Firecrawl and Anchor Browser. A deployment without those keys skips them and leaves them out of the score, so the grade stays fair."],
  ["What identifies Legible's requests?", "Raw fetches send the user agent LegibleBot/1.0 and respect a 3 MB limit. Private and internal addresses are refused."],
];

export function Methodology() {
  const total = CATEGORIES.reduce((s, c) => s + c.rows.reduce((t, r) => t + r.weight, 0), 0);
  return (
    <div className="container section">
      <div className="section-head">
        <span className="eyebrow">Methodology</span>
        <h1 className="display">How the score works.</h1>
        <p className="lede">
          22 checks in five categories, each with a weight. A check scores between 0 and 1, and your grade is the weighted average out of 100.
          A is 90 and up, B is 80, C is 65, D is 50, and anything lower is F.
        </p>
      </div>

      <div className="grid" style={{ gap: 20, marginTop: 36 }}>
        {CATEGORIES.map((c) => {
          const w = c.rows.reduce((t, r) => t + r.weight, 0);
          return (
            <div className="card card-pad" key={c.key}>
              <div className="card-title">
                <h3>{c.label}</h3>
                <span className="hint">{Math.round((w / total) * 100)}% of the score</span>
              </div>
              <p className="muted" style={{ marginTop: 0 }}>{c.intro}</p>
              <table className="board weights">
                <thead><tr><th>Check</th><th>What passes</th><th>Weight</th></tr></thead>
                <tbody>
                  {c.rows.map((r) => (
                    <tr key={r.title}>
                      <td style={{ width: "30%" }}><strong>{r.title}</strong>{r.needs ? <span className="partner-tag" style={{ marginLeft: 8 }}>{r.needs}</span> : null}</td>
                      <td className="muted">{r.why}</td>
                      <td className="mono">×{r.weight}</td>
                    </tr>
                  ))}
                </tbody>
              </table>
            </div>
          );
        })}
      </div>

      <div className="section-head" style={{ marginTop: 64 }}>
        <span className="eyebrow">Questions</span>
        <h2 className="display" style={{ fontSize: 40 }}>Good to know</h2>
      </div>
      <div className="grid grid-2" style={{ marginTop: 20 }}>
        {FAQ.map(([q, a]) => (
          <div className="card card-pad" key={q}>
            <h3>{q}</h3>
            <p className="muted" style={{ marginBottom: 0 }}>{a}</p>
          </div>
        ))}
      </div>

      <p className="muted" style={{ marginTop: 40 }}>
        Ready? <Link to="/" style={{ textDecoration: "underline" }}>Audit a site</Link> or read the <Link to="/api" style={{ textDecoration: "underline" }}>API docs</Link>.
      </p>
    </div>
  );
}
