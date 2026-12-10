// Publication gate: every tracked file must be on the allowlist, and no file (or past blob, with
// --history) may carry an identifier of a private deployment or a credential. Exit 1 on any finding.

import { readFileSync } from "node:fs";

export interface ExportFile {
  path: string;
  content: string;
}

export interface Finding {
  path: string;
  problem: string;
}

const PLACEHOLDER_ID = "00000000-0000-0000-0000-000000000000";

// Patterns are written so this file does not match itself.
const FORBIDDEN: { name: string; pattern: RegExp }[] = [
  { name: "hosted edition domain", pattern: /shtrl\.ink/i },
  { name: "private account name", pattern: /kembec\s+sites/i },
  { name: "private email address", pattern: /@kembec\.com/i },
  { name: "tag of a private repository", pattern: /legacy-20(24)/ },
  { name: "real D1 database id", pattern: /database_id\s*=\s*"([^"]*)"/ },
  { name: "Cloudflare account id", pattern: /^\s*account_id\s*=/m },
  { name: "route or custom domain", pattern: /^\s*(routes?|custom_domain|zone_name|zone_id)\s*=/m },
  { name: "private key", pattern: /-----BEGIN [A-Z ]*PRIVATE KEY-----/ },
  { name: "GitHub token", pattern: /\b(ghp|gho|ghu|ghs|ghr)_[A-Za-z0-9]{36}\b|github_pat_[A-Za-z0-9_]{20,}/ },
  { name: "AWS access key", pattern: /\bAKIA[0-9A-Z]{16}\b/ },
  { name: "Slack token", pattern: /\bxox[abprs]-[A-Za-z0-9-]{10,}/ },
  { name: "secret API key", pattern: /\bsk-[A-Za-z0-9_-]{20,}/ },
  { name: "Cloudflare token with a value", pattern: /CLOUDFLARE_API_TOKEN\s*[=:]\s*\S{20,}/ },
  { name: "configured salt", pattern: /^CLIENT_KEY_SALT\s*=\s*(?!change-me\s*$)\S+/m },
];

export function parseAllowlist(text: string): string[] {
  return text
    .split("\n")
    .map((line) => line.replace(/#.*/, "").trim())
    .filter(Boolean);
}

export function isAllowed(path: string, allowlist: string[]): boolean {
  return allowlist.some((entry) => (entry.endsWith("/") ? path.startsWith(entry) : path === entry));
}

export function checkExport(files: ExportFile[], allowlist: string[], requireAllowlist = true): Finding[] {
  const findings: Finding[] = [];
  for (const file of files) {
    if (requireAllowlist && !isAllowed(file.path, allowlist)) {
      findings.push({ path: file.path, problem: "not on the export allowlist" });
    }
    for (const { name, pattern } of FORBIDDEN) {
      const match = file.content.match(pattern);
      if (!match) continue;
      if (name === "real D1 database id" && match[1] === PLACEHOLDER_ID) continue;
      findings.push({ path: file.path, problem: name });
    }
  }
  return findings;
}

function git(args: string[], input?: string): Buffer {
  const run = Bun.spawnSync(["git", ...args], { stdin: input === undefined ? "ignore" : Buffer.from(input), stdout: "pipe", stderr: "pipe" });
  if (run.exitCode !== 0) throw new Error(`git ${args.join(" ")}: ${run.stderr.toString()}`);
  return run.stdout;
}

function trackedFiles(): ExportFile[] {
  return git(["ls-files", "-z"])
    .toString()
    .split("\0")
    .filter(Boolean)
    .map((path) => ({ path, content: readFileSync(path, "utf8") }));
}

// Every blob reachable from any ref, so a secret removed in a later commit still fails the gate.
// One `cat-file --batch` call: spawning git per object is too slow on a loaded machine.
function historyBlobs(): ExportFile[] {
  const names = new Map<string, string>();
  for (const line of git(["rev-list", "--all", "--objects"]).toString().split("\n")) {
    const [sha, ...rest] = line.split(" ");
    if (sha && !names.has(sha)) names.set(sha, rest.join(" "));
  }
  const out = git(["cat-file", "--batch"], [...names.keys()].join("\n") + "\n");
  const blobs: ExportFile[] = [];
  let offset = 0;
  while (offset < out.length) {
    const headerEnd = out.indexOf(10, offset);
    const [sha, type, size] = out.subarray(offset, headerEnd).toString().split(" ");
    const bodyStart = headerEnd + 1;
    const bodyEnd = bodyStart + Number(size);
    if (type === "blob") {
      blobs.push({ path: `${names.get(sha)}@${sha.slice(0, 7)}`, content: out.subarray(bodyStart, bodyEnd).toString() });
    }
    offset = bodyEnd + 1;
  }
  return blobs;
}

if (import.meta.main) {
  const allowlist = parseAllowlist(readFileSync("export-allowlist.txt", "utf8"));
  const history = process.argv.includes("--history");
  const findings = [
    ...checkExport(trackedFiles(), allowlist),
    ...(history ? checkExport(historyBlobs(), allowlist, false) : []),
  ];
  for (const finding of findings) console.error(`${finding.path}: ${finding.problem}`);
  console.log(findings.length === 0 ? "export gate: PASS" : `export gate: FAIL (${findings.length})`);
  process.exit(findings.length === 0 ? 0 : 1);
}
