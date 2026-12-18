/** URL handling shared by the mutation that starts audits and the engine. */

export class InvalidUrlError extends Error {}

const PRIVATE_HOST = /^(localhost|.*\.local|.*\.internal|.*\.localhost|metadata\.google\.internal)$/i;

/** Is this an IPv4 or IPv6 literal in a private, loopback, link-local or reserved range? */
export function isPrivateAddress(host: string): boolean {
  const h = host.replace(/^\[|\]$/g, "").toLowerCase();
  const v4 = h.match(/^(\d{1,3})\.(\d{1,3})\.(\d{1,3})\.(\d{1,3})$/);
  if (v4) {
    const [a, b] = [Number(v4[1]), Number(v4[2])];
    return (
      a === 0 || a === 10 || a === 127 || (a === 169 && b === 254) || (a === 172 && b >= 16 && b <= 31) ||
      (a === 192 && b === 168) || (a === 100 && b >= 64 && b <= 127) || a >= 224
    );
  }
  if (h.includes(":")) {
    return h === "::" || h === "::1" || h.startsWith("fc") || h.startsWith("fd") || h.startsWith("fe80") || h.startsWith("::ffff:");
  }
  return false;
}

/**
 * Turn what a person typed ("stripe.com", "https://www.stripe.com/pricing")
 * into the site's homepage URL. Only public http(s) hosts on default ports.
 */
export function normalizeSiteUrl(input: string): { url: string; domain: string } {
  let s = input.trim();
  if (!s) throw new InvalidUrlError("Enter a website address.");
  if (s.length > 2048) throw new InvalidUrlError("That address is too long.");
  if (!/^[a-z][a-z0-9+.-]*:\/\//i.test(s)) s = `https://${s}`;
  let u: URL;
  try {
    u = new URL(s);
  } catch {
    throw new InvalidUrlError("That doesn't look like a website address.");
  }
  if (u.protocol !== "https:" && u.protocol !== "http:") throw new InvalidUrlError("Only http and https sites can be audited.");
  if (u.username || u.password) throw new InvalidUrlError("Addresses with credentials can't be audited.");
  if (u.port && u.port !== "80" && u.port !== "443") throw new InvalidUrlError("Only sites on standard ports can be audited.");
  const host = u.hostname.toLowerCase().replace(/\.$/, "");
  if (!host.includes(".") || PRIVATE_HOST.test(host) || isPrivateAddress(host)) {
    throw new InvalidUrlError("Only public websites can be audited.");
  }
  const domain = host.replace(/^www\./, "");
  return { url: `${u.protocol}//${host}/`, domain };
}
