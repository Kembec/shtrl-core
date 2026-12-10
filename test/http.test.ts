import { describe, expect, test } from "bun:test";
import worker from "../src/index";
import { clientKeyFor, quotaSubject } from "../src/links";
import { createTestDb } from "./sqlite-d1";

const env = { DB: createTestDb(), SELF_HOSTS: "links.example", CLIENT_KEY_SALT: "test-salt" };

function post(body: string): Request {
  return new Request("https://links.example/api/links", {
    method: "POST",
    headers: { "content-type": "application/json", "cf-connecting-ip": "203.0.113.9" },
    body,
  });
}

describe("POST /api/links body handling", () => {
  test.each(["null", "[]", "42", "\"x\"", "{bad json"])("a %s body is a 422 rejection, not a 500", async (body) => {
    const response = await worker.fetch(post(body), env as never);
    expect(response.status).toBe(422);
    expect(await response.json()).toMatchObject({ error: "empty" });
  });

  test("a valid body still creates the link", async () => {
    const response = await worker.fetch(post(JSON.stringify({ url: "https://example.com/" })), env as never);
    expect(response.status).toBe(201);
  });
});

describe("quota subject", () => {
  test("groups IPv6 clients by /64", async () => {
    expect(quotaSubject("2001:db8:1:2:aaaa::1")).toBe("2001:db8:1:2::/64");
    expect(await clientKeyFor("2001:db8:1:2::1", "s")).toBe(await clientKeyFor("2001:db8:1:2:ffff::9", "s"));
    expect(await clientKeyFor("2001:db8:1:2::1", "s")).not.toBe(await clientKeyFor("2001:db8:1:3::1", "s"));
  });

  test("keeps IPv4 and unparseable addresses whole", () => {
    expect(quotaSubject("203.0.113.9")).toBe("203.0.113.9");
    expect(quotaSubject("::ffff:203.0.113.9")).toBe("::ffff:203.0.113.9");
    expect(quotaSubject("::ffff:cb00:7109")).not.toBe(quotaSubject("::ffff:cb00:710a"));
  });
});
