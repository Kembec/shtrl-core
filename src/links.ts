// Use cases: create a temporary link and resolve one. Time is passed in so tests control the clock.

import { generateCode } from "./code";
import type { Config } from "./config";
import { checkDestination, expandIpv6, type PolicyReason } from "./url-policy";
import { findLink, incrementQuota, insertLink } from "./store";

const MAX_CODE_ATTEMPTS = 5;
const QUOTA_WINDOW_SECONDS = 60 * 60;

export type CreateResult =
  | { kind: "created"; code: string; expiresAt: number }
  | { kind: "rejected"; reason: PolicyReason }
  | { kind: "rate_limited"; retryAfter: number }
  | { kind: "no_code" };

export interface CreateInput {
  rawUrl: string;
  clientKey: string;
  now: number;
}

export async function createLink(
  db: D1Database,
  config: Config,
  input: CreateInput,
  nextCode: () => string = () => generateCode(config.codeLength),
): Promise<CreateResult> {
  const policy = checkDestination(input.rawUrl, {
    selfHosts: config.selfHosts,
    blockedHosts: config.blockedHosts,
    maxLength: config.maxUrlLength,
  });
  if (!policy.ok) return { kind: "rejected", reason: policy.reason };

  const windowStart = input.now - (input.now % QUOTA_WINDOW_SECONDS);
  const used = await incrementQuota(db, input.clientKey, windowStart);
  if (used > config.createLimitPerHour) {
    return { kind: "rate_limited", retryAfter: windowStart + QUOTA_WINDOW_SECONDS - input.now };
  }

  const expiresAt = input.now + config.ttlSeconds;
  const review = needsReview(policy.host, config.reviewHosts);
  for (let attempt = 0; attempt < MAX_CODE_ATTEMPTS; attempt++) {
    const code = nextCode();
    const stored = await insertLink(db, {
      code,
      destination: policy.url,
      host: policy.host,
      createdAt: input.now,
      expiresAt,
      review,
    });
    if (stored) return { kind: "created", code, expiresAt };
  }
  return { kind: "no_code" };
}

export type ResolveResult =
  | { kind: "redirect"; destination: string }
  | { kind: "interstitial"; destination: string; host: string }
  | { kind: "not_found" }
  | { kind: "gone" };

export async function resolveLink(db: D1Database, code: string, now: number): Promise<ResolveResult> {
  const link = await findLink(db, code);
  if (!link) return { kind: "not_found" };
  // Expired and disabled answer the same way, so a visitor cannot tell which one it was.
  if (link.status !== "active" || link.expires_at <= now) return { kind: "gone" };
  if (link.review) return { kind: "interstitial", destination: link.destination, host: link.host };
  return { kind: "redirect", destination: link.destination };
}

// Hosts that deserve a visible stop: configured review domains, raw IP addresses and punycode.
export function needsReview(host: string, reviewHosts: string[]): boolean {
  if (/^[0-9.]+$/.test(host) || host.startsWith("[")) return true;
  if (host.split(".").some((label) => label.startsWith("xn--"))) return true;
  return reviewHosts.some((domain) => host === domain || host.endsWith(`.${domain}`));
}

// One IPv6 subscriber usually holds a whole /64; counting each address apart would let
// a single client rotate through 2^64 quota keys.
export function quotaSubject(address: string): string {
  if (!address.includes(":")) return address;
  const hextets = expandIpv6(address);
  // An IPv4 written as IPv6 (::ffff:a.b.c.d in hex) is one IPv4 client, not a /64.
  if (hextets && hextets.slice(0, 4).every((h) => h === 0)) return address.toLowerCase();
  return hextets ?`${hextets.slice(0, 4).map((h) => h.toString(16)).join(":")}::/64` : address;
}

export async function clientKeyFor(address: string, salt: string): Promise<string> {
  const data = new TextEncoder().encode(`${salt}:${quotaSubject(address)}`);
  const digest = await crypto.subtle.digest("SHA-256", data);
  return [...new Uint8Array(digest)].map((b) => b.toString(16).padStart(2, "0")).join("");
}
