// Destination policy: the only gate between user input and a stored redirect.
// It never fetches the destination; every decision comes from the parsed URL alone.

export type PolicyResult =
  | { ok: true; url: string; host: string }
  | { ok: false; reason: PolicyReason };

export type PolicyReason =
  | "empty"
  | "too_long"
  | "malformed"
  | "scheme"
  | "credentials"
  | "private_host"
  | "loop"
  | "blocked"
  | "ambiguous";

export interface PolicyOptions {
  selfHosts: string[];
  blockedHosts: string[];
  maxLength: number;
}

const ALLOWED_SCHEMES = new Set(["http:", "https:"]);
const LOCAL_SUFFIXES = [".localhost", ".local", ".internal", ".lan", ".home.arpa", ".onion"];

export function checkDestination(raw: string, options: PolicyOptions): PolicyResult {
  const input = raw.trim();
  if (!input) return { ok: false, reason: "empty" };
  if (input.length > options.maxLength) return { ok: false, reason: "too_long" };
  // Whitespace, control characters or backslashes inside a URL are parsed differently
  // by browsers and servers; rejecting them avoids a stored link that means two things.
  if (/[\s\u0000-\u001f\u007f\\]/.test(input)) return { ok: false, reason: "ambiguous" };

  let url: URL;
  try {
    url = new URL(input);
  } catch {
    return { ok: false, reason: "malformed" };
  }

  if (!ALLOWED_SCHEMES.has(url.protocol)) return { ok: false, reason: "scheme" };
  if (url.username || url.password || input.includes("@") && hasUserinfo(input)) {
    return { ok: false, reason: "credentials" };
  }

  const host = url.hostname.toLowerCase().replace(/\.$/, "");
  if (!host) return { ok: false, reason: "malformed" };
  if (isPrivateHost(host)) return { ok: false, reason: "private_host" };
  if (matchesAny(host, options.selfHosts)) return { ok: false, reason: "loop" };
  if (matchesAny(host, options.blockedHosts)) return { ok: false, reason: "blocked" };

  return { ok: true, url: url.href, host };
}

function hasUserinfo(input: string): boolean {
  const afterScheme = input.split("//")[1] ?? "";
  const authority = afterScheme.split(/[/?#]/)[0] ?? "";
  return authority.includes("@");
}

function matchesAny(host: string, list: string[]): boolean {
  return list.some((entry) => {
    const domain = entry.toLowerCase();
    return host === domain || host.endsWith(`.${domain}`);
  });
}

export function isPrivateHost(host: string): boolean {
  if (host === "localhost" || LOCAL_SUFFIXES.some((s) => host.endsWith(s))) return true;
  if (!host.includes(".") && !host.startsWith("[")) return true;
  if (host.startsWith("[")) return isPrivateIpv6(host.slice(1, -1));
  const octets = parseIpv4(host);
  if (octets) return isPrivateIpv4(octets);
  return false;
}

function parseIpv4(host: string): number[] | null {
  if (!/^[0-9.]+$/.test(host)) return null;
  const parts = host.split(".").map(Number);
  if (parts.length !== 4 || parts.some((n) => !Number.isInteger(n) || n < 0 || n > 255)) return null;
  return parts;
}

function isPrivateIpv4([a, b]: number[]): boolean {
  if (a === 0 || a === 10 || a === 127) return true;
  if (a === 100 && b >= 64 && b <= 127) return true;
  if (a === 169 && b === 254) return true;
  if (a === 172 && b >= 16 && b <= 31) return true;
  if (a === 192 && b === 168) return true;
  if (a === 198 && (b === 18 || b === 19)) return true;
  return a >= 224;
}

// Ranges that are local, private or carry an IPv4 inside (which may itself be local) are
// rejected whole: a public link never needs an IPv6 literal from a transition range.
function isPrivateIpv6(address: string): boolean {
  const h = expandIpv6(address);
  if (!h) return true;
  const [h0, h1, h2, h3] = h;
  if (h0 === 0 && h1 === 0 && h2 === 0 && h3 === 0) return true; // ::/64: unspecified, loopback, mapped and translated IPv4
  if (h0 === 0x64 && h1 === 0xff9b) return true; // NAT64 64:ff9b::/96 and 64:ff9b:1::/48
  if (h0 === 0x100 && h1 === 0 && h2 === 0 && h3 === 0) return true; // discard 100::/64
  if (h0 === 0x2001 && (h1 === 0 || h1 === 0xdb8)) return true; // Teredo and documentation
  if (h0 === 0x2002) return true; // 6to4
  return h0 >= 0xfc00; // unique local, reserved, link-local, site-local and multicast
}

export function expandIpv6(address: string): number[] | null {
  const halves = address.toLowerCase().split("::");
  if (halves.length > 2) return null;
  const parse = (part: string) =>
    part ? part.split(":").map((x) => (/^[0-9a-f]{1,4}$/.test(x) ? Number.parseInt(x, 16) : Number.NaN)) : [];
  const head = parse(halves[0] ?? "");
  const tail = halves.length === 2 ? parse(halves[1] ?? "") : [];
  const missing = 8 - head.length - tail.length;
  if (missing < 0 || (halves.length === 1 && missing !== 0)) return null;
  const hextets = [...head, ...Array(missing).fill(0), ...tail];
  return hextets.every((n) => Number.isInteger(n) && n >= 0 && n <= 0xffff) ? hextets : null;
}
