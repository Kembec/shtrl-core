import { describe, expect, test } from "bun:test";
import { checkExport, isAllowed, parseAllowlist } from "../scripts/export-gate";

const allowlist = parseAllowlist("# comment\nREADME.md\nsrc/\n");
const hosted = ["shtrl", "ink"].join(".");

describe("export gate", () => {
  test("a clean allowlisted tree passes", () => {
    const files = [
      { path: "README.md", content: "Self-hosted short links." },
      { path: "src/a.ts", content: 'database_id = "00000000-0000-0000-0000-000000000000"' },
    ];
    expect(checkExport(files, allowlist)).toEqual([]);
  });

  test("a file outside the allowlist fails", () => {
    expect(isAllowed("src/x.ts", allowlist)).toBe(true);
    expect(checkExport([{ path: ".env", content: "" }], allowlist)).toEqual([
      { path: ".env", problem: "not on the export allowlist" },
    ]);
  });

  test.each([
    [`see https://${hosted}/abc`, "hosted edition domain"],
    ['database_id = "3f2a9c1e-1111-2222-3333-444455556666"', "real D1 database id"],
    ['account_id = "abc"', "Cloudflare account id"],
    ['routes = [{ pattern = "x.example/*" }]', "route or custom domain"],
    [`token: ${"ghp_"}${"a".repeat(36)}`, "GitHub token"],
    [`${"AKIA"}ABCDEFGHIJKLMNOP`, "AWS access key"],
    ["CLIENT_KEY_SALT=real-production-salt", "configured salt"],
    [`-----BEGIN ${"PRIVATE"} KEY-----`, "private key"],
  ])("%s is rejected", (content, problem) => {
    expect(checkExport([{ path: "src/x.ts", content }], allowlist)).toEqual([{ path: "src/x.ts", problem }]);
  });

  test("the example salt is allowed", () => {
    expect(checkExport([{ path: "src/x", content: "CLIENT_KEY_SALT=change-me\n" }], allowlist)).toEqual([]);
  });
});
