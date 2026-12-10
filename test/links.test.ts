import { describe, expect, test } from "bun:test";
import { generateCode, isValidCode } from "../src/code";
import { readConfig } from "../src/config";
import { createLink, needsReview, resolveLink } from "../src/links";
import { deleteExpired } from "../src/store";
import { createTestDb, rawDb } from "./sqlite-d1";

const config = readConfig({
  DB: undefined as unknown as D1Database,
  SELF_HOSTS: "links.example",
  REVIEW_HOSTS: "review.example",
  CREATE_LIMIT_PER_HOUR: "3",
  CLIENT_KEY_SALT: "test-salt",
});
const NOW = 1_800_000_000;
const DAY = 24 * 60 * 60;

function create(db: D1Database, rawUrl: string, now = NOW, clientKey = "client-a", nextCode?: () => string) {
  return createLink(db, config, { rawUrl, clientKey, now }, nextCode);
}

describe("createLink and resolveLink", () => {
  test("stores the exact URL and redirects to it before expiry", async () => {
    const db = createTestDb();
    const url = "https://example.com/path?q=a%20b#x";
    const created = await create(db, url);
    if (created.kind !== "created") throw new Error(created.kind);
    expect(created.expiresAt).toBe(NOW + DAY);
    expect(await resolveLink(db, created.code, NOW + DAY - 1)).toEqual({ kind: "redirect", destination: url });
  });

  test("an expired link answers gone, even if it resolved before", async () => {
    const db = createTestDb();
    const created = await create(db, "https://example.com/");
    if (created.kind !== "created") throw new Error(created.kind);
    expect((await resolveLink(db, created.code, NOW + 10)).kind).toBe("redirect");
    expect(await resolveLink(db, created.code, NOW + DAY)).toEqual({ kind: "gone" });
  });

  test("a disabled link does not redirect and looks like an expired one", async () => {
    const db = createTestDb();
    const created = await create(db, "https://example.com/");
    if (created.kind !== "created") throw new Error(created.kind);
    rawDb(db).query("UPDATE links SET status = 'disabled' WHERE code = ?").run(created.code);
    expect(await resolveLink(db, created.code, NOW + 10)).toEqual({ kind: "gone" });
  });

  test("an unknown code is not found", async () => {
    expect(await resolveLink(createTestDb(), "zzzzzzzz", NOW)).toEqual({ kind: "not_found" });
  });

  test("a forced collision never overwrites the existing link", async () => {
    const db = createTestDb();
    const codes = ["aaaaaaaa", "aaaaaaaa", "bbbbbbbb"];
    const first = await create(db, "https://first.example/", NOW, "client-a", () => codes.shift()!);
    const second = await create(db, "https://second.example/", NOW, "client-b", () => codes.shift()!);
    expect(first).toMatchObject({ kind: "created", code: "aaaaaaaa" });
    expect(second).toMatchObject({ kind: "created", code: "bbbbbbbb" });
    expect(await resolveLink(db, "aaaaaaaa", NOW)).toEqual({ kind: "redirect", destination: "https://first.example/" });
  });

  test("gives up after repeated collisions instead of overwriting", async () => {
    const db = createTestDb();
    await create(db, "https://first.example/", NOW, "client-a", () => "cccccccc");
    const again = await create(db, "https://second.example/", NOW, "client-b", () => "cccccccc");
    expect(again).toEqual({ kind: "no_code" });
  });

  test("the quota answers rate_limited after the hourly limit and resets next window", async () => {
    const db = createTestDb();
    for (let i = 0; i < 3; i++) expect((await create(db, `https://example.com/${i}`)).kind).toBe("created");
    const limited = await create(db, "https://example.com/4");
    expect(limited.kind).toBe("rate_limited");
    expect((await create(db, "https://example.com/5", NOW, "client-b")).kind).toBe("created");
    expect((await create(db, "https://example.com/6", NOW + 3600)).kind).toBe("created");
  });

  test("a rejected URL is not stored and does not use quota", async () => {
    const db = createTestDb();
    expect(await create(db, "javascript:alert(1)")).toEqual({ kind: "rejected", reason: "scheme" });
    const count = rawDb(db).query("SELECT COUNT(*) AS n FROM links").get() as { n: number };
    expect(count.n).toBe(0);
  });

  test("review hosts, IP literals and punycode go through the interstitial", async () => {
    const db = createTestDb();
    const created = await create(db, "https://login.review.example/");
    if (created.kind !== "created") throw new Error(created.kind);
    expect(await resolveLink(db, created.code, NOW)).toMatchObject({ kind: "interstitial", host: "login.review.example" });
    expect(needsReview("93.184.216.34", [])).toBe(true);
    expect(needsReview("xn--pple-43d.com", [])).toBe(true);
    expect(needsReview("example.com", [])).toBe(false);
  });

  test("cleanup deletes links past the grace period only", async () => {
    const db = createTestDb();
    const created = await create(db, "https://example.com/");
    if (created.kind !== "created") throw new Error(created.kind);
    await deleteExpired(db, NOW + DAY - 1, NOW);
    expect((await resolveLink(db, created.code, NOW + DAY)).kind).toBe("gone");
    await deleteExpired(db, NOW + DAY + 1, NOW);
    expect((await resolveLink(db, created.code, NOW + DAY)).kind).toBe("not_found");
  });
});

describe("codes", () => {
  test("generated codes have the requested length and pass validation", () => {
    for (let i = 0; i < 200; i++) {
      const code = generateCode(8);
      expect(code).toHaveLength(8);
      expect(isValidCode(code)).toBe(true);
    }
  });

  test("paths that are not codes are rejected", () => {
    for (const path of ["", "abc", "api/links", "aaaa-bbbb", "aaaaaaa0", "favicon.ico"]) {
      expect(isValidCode(path)).toBe(false);
    }
  });
});
