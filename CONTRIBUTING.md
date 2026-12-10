# Contributing to shtrl-core

Thanks for helping. shtrl-core is a self-hostable link shortener: a Cloudflare Worker with D1 whose links
expire within 24 hours.

## Before you start

```sh
bun install
cp .dev.vars.example .dev.vars        # set CLIENT_KEY_SALT
bun run db:migrate:local
bun run dev
```

## Changes

- Commits: [Conventional Commits](https://www.conventionalcommits.org/)
  (`feat:`, `fix:`, `perf:`, `docs:`, `chore:`), one concern per commit.
- Behaviour changes come with a test in `test/` and pass `bun test` and `bun run typecheck`.
- A new file in the repository goes on `export-allowlist.txt`, or the export check fails.
- Performance claims come with a measurement (before/after, how measured).
- Never commit account ids, database ids, routes, domains of your own deployment, keys or tokens:
  `bun run check:export --history` must pass.

## Pull requests

Describe what changed, why, and how you tested it. CI runs the export check, the tests and the
typecheck on every pull request.
