/**
 * A small, dependency-free HTML reader.
 *
 * Legible runs inside Convex functions, where there is no DOM. We only need
 * what an AI agent sees when it fetches a page without running JavaScript:
 * tags, attributes and visible text. This reader is forgiving by design and
 * never throws on malformed markup.
 */

export type Tag = {
  name: string;
  attrs: Record<string, string>;
  /** Visible text between this opening tag and its matching close, when cheap to capture. */
  text?: string;
};

export type ParsedHtml = {
  tags: Tag[];
  /** Visible text with scripts, styles, templates and comments removed. */
  text: string;
  /** Raw JSON-LD blocks (unparsed strings). */
  jsonLd: string[];
  title: string;
  htmlLang: string | null;
  bytes: number;
};

const SKIP_CONTENT = new Set(["script", "style", "noscript", "template", "svg", "head"]);
const VOID = new Set([
  "area", "base", "br", "col", "embed", "hr", "img", "input", "link", "meta",
  "param", "source", "track", "wbr",
]);

const ENTITY: Record<string, string> = {
  amp: "&", lt: "<", gt: ">", quot: '"', apos: "'", nbsp: " ", copy: "©",
  reg: "®", trade: "™", hellip: "…", mdash: "—", ndash: "–", rsquo: "’",
  lsquo: "‘", rdquo: "”", ldquo: "“", middot: "·", bull: "•",
};

export function decodeEntities(s: string): string {
  return s.replace(/&(#x[0-9a-f]+|#\d+|[a-z]+);/gi, (m, code: string) => {
    if (code[0] === "#") {
      const n = code[1].toLowerCase() === "x" ? parseInt(code.slice(2), 16) : parseInt(code.slice(1), 10);
      if (!Number.isFinite(n) || n <= 0 || n > 0x10ffff) return m;
      try {
        return String.fromCodePoint(n);
      } catch {
        return m;
      }
    }
    return ENTITY[code.toLowerCase()] ?? m;
  });
}

function parseAttrs(src: string): Record<string, string> {
  const attrs: Record<string, string> = {};
  const re = /([^\s"'<>\/=]+)(?:\s*=\s*(?:"([^"]*)"|'([^']*)'|([^\s"'=<>`]+)))?/g;
  let m: RegExpExecArray | null;
  while ((m = re.exec(src))) {
    const key = m[1].toLowerCase();
    if (key in attrs) continue;
    attrs[key] = decodeEntities(m[2] ?? m[3] ?? m[4] ?? "");
  }
  return attrs;
}

export function collapse(s: string): string {
  return s.replace(/\s+/g, " ").trim();
}

/**
 * Parse an HTML document. Text inside <head>, scripts and styles is ignored for
 * the visible-text extraction, but <title> and JSON-LD are captured separately.
 */
export function parseHtml(html: string): ParsedHtml {
  const tags: Tag[] = [];
  const jsonLd: string[] = [];
  const textParts: string[] = [];
  let title = "";
  let htmlLang: string | null = null;

  // Remove comments and CDATA up front.
  const src = html.replace(/<!--[\s\S]*?-->/g, " ").replace(/<!\[CDATA\[[\s\S]*?\]\]>/g, " ");

  const tagRe = /<\/?([a-zA-Z][a-zA-Z0-9:-]*)([^>]*)>/g;
  let lastIndex = 0;
  const skipStack: string[] = [];
  /** Open tags whose inner text we capture (headings, links, buttons, labels). */
  const capture: { tag: Tag; start: number; name: string }[] = [];
  const CAPTURE = new Set(["h1", "h2", "h3", "h4", "h5", "h6", "a", "button", "label", "title"]);

  let m: RegExpExecArray | null;
  while ((m = tagRe.exec(src))) {
    const between = src.slice(lastIndex, m.index);
    if (skipStack.length === 0 && between) textParts.push(between);
    lastIndex = tagRe.lastIndex;

    const isClose = m[0][1] === "/";
    const name = m[1].toLowerCase();

    if (isClose) {
      if (skipStack.length && skipStack[skipStack.length - 1] === name) skipStack.pop();
      for (let i = capture.length - 1; i >= 0; i--) {
        if (capture[i].name === name) {
          const inner = src.slice(capture[i].start, m.index);
          const t = collapse(decodeEntities(inner.replace(/<[^>]+>/g, " ")));
          capture[i].tag.text = t;
          if (name === "title" && !title) title = t;
          capture.splice(i, 1);
          break;
        }
      }
      continue;
    }

    const attrs = parseAttrs(m[2]);
    const tag: Tag = { name, attrs };
    tags.push(tag);

    if (name === "html" && attrs.lang) htmlLang = attrs.lang;

    if (name === "script") {
      const end = src.toLowerCase().indexOf("</script", tagRe.lastIndex);
      const body = src.slice(tagRe.lastIndex, end === -1 ? src.length : end);
      if ((attrs.type ?? "").toLowerCase().includes("ld+json")) jsonLd.push(body.trim());
      tagRe.lastIndex = end === -1 ? src.length : end;
      lastIndex = tagRe.lastIndex;
      continue;
    }
    if (name === "style") {
      const end = src.toLowerCase().indexOf("</style", tagRe.lastIndex);
      tagRe.lastIndex = end === -1 ? src.length : end;
      lastIndex = tagRe.lastIndex;
      continue;
    }

    if (CAPTURE.has(name)) capture.push({ tag, start: tagRe.lastIndex, name });
    if (SKIP_CONTENT.has(name) && name !== "head" && !m[0].endsWith("/>") && !VOID.has(name)) {
      skipStack.push(name);
    }
    if (name === "head") skipStack.push("head");
    if (name === "body") {
      // Some pages never close <head>; the body always ends it.
      const idx = skipStack.lastIndexOf("head");
      if (idx !== -1) skipStack.splice(idx, 1);
    }
  }
  if (skipStack.length === 0) textParts.push(src.slice(lastIndex));

  const text = collapse(decodeEntities(textParts.join(" ")));
  return { tags, text, jsonLd, title, htmlLang, bytes: byteLength(html) };
}

export function byteLength(s: string): number {
  let n = 0;
  for (let i = 0; i < s.length; i++) {
    const c = s.charCodeAt(i);
    if (c < 0x80) n += 1;
    else if (c < 0x800) n += 2;
    else if (c >= 0xd800 && c <= 0xdbff) {
      n += 4;
      i++;
    } else n += 3;
  }
  return n;
}

export function wordCount(s: string): number {
  const m = s.match(/[\p{L}\p{N}][\p{L}\p{N}'’-]*/gu);
  return m ? m.length : 0;
}

/** Rough token estimate used by most tokenizers for English text: ~4 chars per token. */
export function estimateTokens(s: string): number {
  return Math.ceil(s.length / 4);
}

export function findMeta(tags: Tag[], key: string): string | null {
  const k = key.toLowerCase();
  for (const t of tags) {
    if (t.name !== "meta") continue;
    const n = (t.attrs.name ?? t.attrs.property ?? "").toLowerCase();
    if (n === k) return t.attrs.content ?? "";
  }
  return null;
}

export function findLink(tags: Tag[], rel: string): string | null {
  for (const t of tags) {
    if (t.name !== "link") continue;
    const rels = (t.attrs.rel ?? "").toLowerCase().split(/\s+/);
    if (rels.includes(rel)) return t.attrs.href ?? "";
  }
  return null;
}
