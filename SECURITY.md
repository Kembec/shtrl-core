# Security policy

## Reporting a vulnerability

Please report security problems privately, never in a public issue,
discussion or pull request:

1. Use GitHub's **"Report a vulnerability"** button on this repository's
   *Security* tab (a private advisory only the maintainers see).
2. If that button is not there, open an issue titled **"Security contact
   request"** with no details at all; a maintainer will answer with a
   private channel.

Include the shtrl-core version (`package.json` or the release tag), what an
attacker can do, and the steps to reproduce. Please do not test against
other people's deployments or links.

## What to expect

shtrl-core is a small project; these are commitments we can keep:

| Step | Target |
|---|---|
| Acknowledge the report | 3 working days |
| First assessment (valid? severity?) | 7 days |
| Fix or mitigation for Critical / High | as fast as possible |
| Public advisory | after a fixed release is available, crediting the reporter if they wish |

We do not pay bounties. We will not take legal action against good-faith
research that respects users' privacy and gives us time to fix.

## Scope

In scope: this repository's code (the Worker in `src/`, the D1 migrations,
the export check in `scripts/` and the workflow). Issues in Cloudflare
Workers or D1 themselves belong to Cloudflare
(https://hackerone.com/cloudflare); a deployment run by someone else is
that operator's responsibility.
