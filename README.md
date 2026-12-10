# shtrl-core

Self-hostable short links that expire within 24 hours. A Cloudflare Worker with D1, built and tested with Bun.
No account is needed to create a link, the destination is never fetched, and nothing is cached on the way out.

## Run it locally

```sh
bun install
cp .dev.vars.example .dev.vars        # set CLIENT_KEY_SALT
bun run db:migrate:local
bun run dev
```

## Test

```sh
bun test
bun run typecheck
bun run check:export --history        # allowlist and secret scan over the tree and every past blob
```

## Behaviour

- `POST /api/links` with `{"url": "https://…"}` returns `{code, short_url, expires_at}` (201), `422` with the
  rejection reason, or `429` with `retry-after` when the hourly quota per client is used up.
- `GET /<code>` redirects with `302` and `cache-control: no-store`; an expired or disabled link answers `410`
  and an unknown one `404`, with the same page for both expired and disabled.
- Only `http` and `https` destinations are accepted. Credentials, local and private addresses (IPv4 and IPv6,
  including mapped and embedded forms), links back to `SELF_HOSTS`, configured blocked domains and ambiguous
  input are rejected.
- IP-literal, punycode and configured review domains open an interstitial that shows the host before leaving.
- Codes come from `crypto.getRandomValues` with rejection sampling; a collision never overwrites a link.

## Configuration

All values live in `wrangler.toml` `[vars]` or in secrets; the code only holds domain limits.

| Variable | Default | Meaning |
|---|---|---|
| `SITE_NAME` | `shtrl` | Title of the home page |
| `SELF_HOSTS` | — | Comma-separated hosts that serve the Worker; links to them are loops |
| `BLOCKED_HOSTS` | — | Domains (and their subdomains) that are rejected |
| `REVIEW_HOSTS` | — | Domains that always show the interstitial |
| `CREATE_LIMIT_PER_HOUR` | `30` | Links per client per hour (IPv6 counted per /64) |
| `DEFAULT_TTL_SECONDS` | `86400` | Lifetime of a link, capped at 24 h |
| `CODE_LENGTH` | `8` | Code length, between 6 and 16 |
| `CLEANUP_GRACE_SECONDS` | `86400` | How long an expired link is kept before the hourly cleanup deletes it |
| `CLIENT_KEY_SALT` | — | Secret, required. Salt for hashing client addresses in the quota table |

## Retention

Links expire logically at `expires_at`. An hourly cron deletes them once `CLEANUP_GRACE_SECONDS` have passed,
and quota rows older than two hours. Client addresses are stored only as a salted SHA-256 hash. Logs record the
code, never the destination. If you restore a D1 backup, run the cleanup afterwards: a restore can bring back
links that had already been deleted.

## Deploy your own

Create a D1 database in your Cloudflare account, put its id in `wrangler.toml` (or an environment override kept
out of the repository), set `CLIENT_KEY_SALT` with `wrangler secret put`, add your route or custom domain,
then run `bunx wrangler d1 migrations apply shtrl --remote` and `bunx wrangler deploy`.

## Licence

Apache-2.0. See `LICENSE` and `NOTICE`.
