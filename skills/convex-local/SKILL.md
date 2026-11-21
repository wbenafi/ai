---
name: convex-local
description: Run a private, self-hosted Convex backend for the current git worktree — seeded with a read-only copy of the project's cloud dev data — plus, when the project configures them, local S3/R2 storage and the app dev server. Each worktree gets its own ports, database and files, so several worktrees and agents can test at the same time without touching the shared cloud dev deployment. Use whenever you need to run or verify an app that uses Convex, test a convex/ or schema change against realistic data, or check UI in the browser — instead of `npx convex dev`, which pushes to the shared cloud dev deployment.
---

# convex-local: one local Convex per worktree

`npx convex dev` pushes a branch's functions and schema to the **cloud dev deployment that every worktree of the project shares**. Two agents doing that at once overwrite each other, and one branch's schema change breaks the others. This skill gives each worktree its own stack instead:

- a self-hosted `convex-local-backend` process with its own SQLite database,
- a copy of the cloud dev **data and Convex env vars** (read-only export, fitted to this worktree's schema),
- a watcher that pushes the Convex functions on every change,
- optional **local S3/R2 storage** whose public buckets fall back to the cloud bucket for files that only exist there,
- optional **app dev server** (Next.js by default) wired to all of the above,
- stable ports per worktree, allocated across every project on the machine.

## Commands

Run from anywhere inside the project checkout. `CL` is this skill's script:

```bash
CL="<this skill's directory>/scripts/convex-local.mjs"   # e.g. ~/.claude/skills/convex-local/scripts/convex-local.mjs

node "$CL" start          # backend + data copy + watcher + S3 + app; returns when everything is ready
node "$CL" status         # URLs, ports, what is running, when data was copied
node "$CL" convex <cmd>   # any Convex CLI command against THIS worktree's backend
node "$CL" stop           # stop everything this worktree started
node "$CL" reset          # stop and delete local data; next start copies cloud dev again
```

`start` options: `--no-app`, `--no-watch`, `--no-s3` (app uses the storage settings from the env file instead), `--reseed` (copy cloud dev again, replacing local data), `--refresh-snapshot` (with a first start or `--reseed`: export a new snapshot instead of reusing one under 24 h old).

Examples:

```bash
node "$CL" convex data products --limit 5
node "$CL" convex run myModule:myQuery '{"slug":"demo"}'
node "$CL" convex run --identity '{"subject":"<auth user id>"}' myModule:myMutation '{}'
node "$CL" convex env list
```

Logs live in `.convex-local/logs/`: `backend.log`, `convex-dev.log` (pushes and function logs), `s3.log`, `app.log`.

## Requirements

- Node 20+, git, `unzip` and `zip` (macOS or Linux).
- The project's dependencies are installed in this worktree (`npm ci`); the script uses the project's own `convex` package.
- The project's env file (`.env.local` by default, in the worktree or the main checkout) has `CONVEX_DEPLOYMENT=dev:<name>` and the user is logged in to Convex (`npx convex login`). The script refuses to export from anything that isn't a `dev:` deployment.
- Optional `convex-local.json` at the repo root for the app command, extra app env vars and local S3. Read `references/config.md` when adding or changing one.

## Rules

- **Never run `npx convex dev` to test a branch.** Against a self-hosted backend, `convex dev` also rewrites `.env.local` (removes `CONVEX_DEPLOYMENT`, replaces the Convex URLs). The script pushes with `convex deploy`, which doesn't, restores `.env.local` if the CLI ever changes it, and blocks `node "$CL" convex dev`.
- Use `node "$CL" convex …` instead of setting `CONVEX_SELF_HOSTED_*` yourself.
- Stop what you started before handing work back (`stop`), unless the user wants it left running.
- Never commit `.convex-local/` (it ignores itself) or print the admin key in `.convex-local/convex.env`.

## What happens on the first start

1. Ports come from a slot in `~/.cache/convex-local/registry.json` (4 consecutive ports from 41000 up: backend, HTTP actions, app, S3), chosen from a hash of the worktree path and kept for that worktree.
2. The backend starts with its data in `.convex-local/data/`.
3. **Read-only** against cloud dev: `convex env list` is copied into the local deployment, and `convex export` creates a snapshot (cached in `~/.cache/convex-local/snapshots/<deployment>/`, last 3, reused for 24 h).
4. This worktree's functions and schema are pushed. The snapshot is then **fitted to the schema that was just pushed**: the shared cloud dev data often has fields or tables from other branches, so unknown fields are dropped, documents that still don't match are skipped, and unknown tables are skipped. Each change is printed and saved to `.convex-local/import-report.json`.
5. The fitted snapshot replaces all local data (`convex import --replace-all`).

If a branch changes the schema, the import shows how real dev data fits it: skipped documents mean existing data would fail the new validator, so the change needs a migration or an optional field.

## Local S3/R2 storage

When `convex-local.json` has an `s3` section, `start` runs an S3-compatible server (the `@20minutes/s3rver` fork, taken from the project if installed, otherwise installed once into `~/.cache/convex-local/tools`):

- Buckets marked `public` allow unsigned reads; everything else requires a valid signature.
- CORS allows the app's origin, so browser uploads with presigned URLs work.
- A public bucket with a `fallbackUrl` downloads missing keys from the cloud bucket's public URL (read-only) on first read or `CopyObject`, then serves them locally. New uploads stay local.
- Documents copied from cloud dev may hold absolute file URLs; those still load from the cloud bucket's public URL, read-only.

## Not covered

- Auth providers (Clerk, Auth0…) stay the same development instance as cloud dev.
- External callbacks (webhooks, OAuth redirects) can't reach `127.0.0.1`.
- Convex file storage (`_storage`) isn't copied, and private cloud buckets have no fallback.
- Crons run locally on the copied data.

## Troubleshooting

- **"Port … is used by another process"**: check `lsof -nP -iTCP:<port>`; if it's a stale run of this worktree, `stop` then `start`.
- **Push failed** (in `convex-dev.log`): fix the code; the watcher retries on the next save. Pushes skip type checking, so run the project's typecheck separately.
- **Backend won't start after a Convex upgrade**: the script keeps the backend binary that created the database; if that binary is gone, `reset`.
- **Need fresh data**: `start --reseed --refresh-snapshot`.

Tests for the snapshot fitting: `node --test skills/convex-local/scripts/lib/*.test.mjs` from the repo root.
