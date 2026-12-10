// Every operational value comes from the Worker environment; the code only holds domain limits.

export const MAX_TTL_SECONDS = 24 * 60 * 60;

export interface Env {
  DB: D1Database;
  SITE_NAME?: string;
  SELF_HOSTS?: string;
  BLOCKED_HOSTS?: string;
  REVIEW_HOSTS?: string;
  CREATE_LIMIT_PER_HOUR?: string;
  DEFAULT_TTL_SECONDS?: string;
  CODE_LENGTH?: string;
  CLEANUP_GRACE_SECONDS?: string;
  CLIENT_KEY_SALT?: string;
}

export interface Config {
  siteName: string;
  selfHosts: string[];
  blockedHosts: string[];
  reviewHosts: string[];
  createLimitPerHour: number;
  ttlSeconds: number;
  codeLength: number;
  cleanupGraceSeconds: number;
  clientKeySalt: string;
  maxUrlLength: number;
}

export function readConfig(env: Env): Config {
  if (!env.CLIENT_KEY_SALT) throw new Error("CLIENT_KEY_SALT is not configured");
  return {
    siteName: env.SITE_NAME?.trim() || "shtrl",
    selfHosts: list(env.SELF_HOSTS),
    blockedHosts: list(env.BLOCKED_HOSTS),
    reviewHosts: list(env.REVIEW_HOSTS),
    createLimitPerHour: positiveInt(env.CREATE_LIMIT_PER_HOUR, 30),
    ttlSeconds: Math.min(positiveInt(env.DEFAULT_TTL_SECONDS, MAX_TTL_SECONDS), MAX_TTL_SECONDS),
    codeLength: Math.min(Math.max(positiveInt(env.CODE_LENGTH, 8), 6), 16),
    cleanupGraceSeconds: positiveInt(env.CLEANUP_GRACE_SECONDS, MAX_TTL_SECONDS),
    clientKeySalt: env.CLIENT_KEY_SALT,
    maxUrlLength: 2048,
  };
}

function list(value: string | undefined): string[] {
  return (value ?? "")
    .split(",")
    .map((item) => item.trim().toLowerCase())
    .filter(Boolean);
}

function positiveInt(value: string | undefined, fallback: number): number {
  const parsed = Number(value);
  return Number.isInteger(parsed) && parsed > 0 ? parsed : fallback;
}
