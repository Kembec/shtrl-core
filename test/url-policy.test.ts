import { describe, expect, test } from "bun:test";
import { checkDestination, type PolicyReason } from "../src/url-policy";

const options = { selfHosts: ["links.example"], blockedHosts: ["bad.example"], maxLength: 2048 };

describe("checkDestination", () => {
  test("keeps a public https URL exactly", () => {
    const url = "https://example.com/a/b?x=1&y=%C3%B1#frag";
    expect(checkDestination(url, options)).toEqual({ ok: true, url, host: "example.com" });
  });

  test.each([
    ["javascript:alert(1)", "scheme"],
    ["data:text/html,<b>x</b>", "scheme"],
    ["ftp://example.com/file", "scheme"],
    ["https://user:pass@example.com/", "credentials"],
    ["https://user@example.com/", "credentials"],
    ["http://localhost:8080/", "private_host"],
    ["http://127.0.0.1/", "private_host"],
    ["http://2130706433/", "private_host"],
    ["http://0x7f.1/", "private_host"],
    ["http://10.1.2.3/", "private_host"],
    ["http://172.16.0.1/", "private_host"],
    ["http://192.168.1.1/", "private_host"],
    ["http://169.254.169.254/latest", "private_host"],
    ["http://[::1]/", "private_host"],
    ["http://[fd00::1]/", "private_host"],
    ["http://[::ffff:127.0.0.1]/", "private_host"],
    ["http://[::127.0.0.1]/", "private_host"],
    ["http://[64:ff9b::a00:1]/", "private_host"],
    ["http://[2002:7f00:1::]/", "private_host"],
    ["http://[2001::1]/", "private_host"],
    ["http://[fe80::1]/", "private_host"],
    ["http://[::ffff:0:7f00:1]/", "private_host"],
    ["http://[fe00::1]/", "private_host"],
    ["http://[ff02::1]/", "private_host"],
    ["http://printer.local/", "private_host"],
    ["http://intranet/", "private_host"],
    ["https://links.example/abc12345", "loop"],
    ["https://www.links.example/abc12345", "loop"],
    ["https://bad.example/x", "blocked"],
    ["https://sub.bad.example/x", "blocked"],
    ["https://exa mple.com/", "ambiguous"],
    ["https://example.com\\@evil.com", "ambiguous"],
    ["https://example.com/\nx", "ambiguous"],
    ["example.com", "malformed"],
    ["", "empty"],
  ] as [string, PolicyReason][])("rejects %s as %s", (input, reason) => {
    expect(checkDestination(input, options)).toEqual({ ok: false, reason });
  });

  test("accepts a public IPv6 literal", () => {
    const result = checkDestination("https://[2606:4700:4700::1111]/", options);
    expect(result.ok).toBe(true);
  });

  test("rejects URLs over the length limit", () => {
    const long = `https://example.com/${"a".repeat(2100)}`;
    expect(checkDestination(long, options)).toEqual({ ok: false, reason: "too_long" });
  });
});
