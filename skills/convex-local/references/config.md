# convex-local.json reference

Optional file at the repo root. Without it, convex-local runs the backend, the data copy and the watcher, and starts `next dev` when the project has `next` installed. It is committed with the project so every worktree and agent uses the same settings.

```json
{
  "envFile": ".env.local",
  "convexDir": "convex",
  "app": {
    "command": ["next", "dev", "--port", "{appPort}"],
    "readyPath": "/",
    "env": {
      "NEXT_PUBLIC_CONVEX_URL": "{convexUrl}",
      "NEXT_PUBLIC_CONVEX_SITE_URL": "{convexSiteUrl}",
      "NEXT_PUBLIC_APP_URL": "{appUrl}",
      "SHARED_SECRET": "{convexEnv.SHARED_SECRET}"
    }
  },
  "s3": {
    "buckets": [
      { "name": "my-public", "public": true, "fallbackUrl": "{env.R2_PUBLIC_URL}" },
      { "name": "my-private" }
    ],
    "corsOrigins": ["{appUrl}"],
    "env": {
      "R2_ENDPOINT": "{s3Endpoint}",
      "R2_ACCESS_KEY_ID": "S3RVER",
      "R2_SECRET_ACCESS_KEY": "S3RVER",
      "R2_BUCKET_NAME": "my-public",
      "R2_PUBLIC_URL": "{s3Endpoint}/my-public"
    }
  }
}
```

## Fields

| Field | Default | Meaning |
| --- | --- | --- |
| `envFile` | `.env.local` | Project env file. Looked up in the worktree, then the main checkout (worktrees usually don't have one). `CONVEX_LOCAL_ENV_FILE` overrides the path. Must contain `CONVEX_DEPLOYMENT=dev:…`. |
| `convexDir` | `convex.json` `functions`, else `convex` | Directory the watcher pushes on change. |
| `app` | `next dev` if `next` is installed | `false` disables it. |
| `app.command` | `["next", "dev", "--port", "{appPort}"]` | First item is resolved in `node_modules/.bin`, then `PATH`. |
| `app.readyPath` | `/` | Polled until the server answers. |
| `app.env` | Convex URLs as `NEXT_PUBLIC_*` | Added on top of the env file's values. `CONVEX_DEPLOYMENT` is always blanked and `PORT` is set to `{appPort}`. |
| `s3` | none | Enables local S3 storage (`--no-s3` skips it for one run). |
| `s3.buckets[]` | | `name`; `public: true` allows unsigned reads; `fallbackUrl` is the cloud bucket's public base URL used to fill missing keys (an empty value disables the fallback). |
| `s3.corsOrigins` | `["{appUrl}"]` | Browser origins allowed to upload with presigned URLs. |
| `s3.env` | | Added to the app's env when local S3 is on, so the app talks to it instead of the cloud bucket. |

## Placeholders

Usable in every string above:

| Placeholder | Value |
| --- | --- |
| `{convexUrl}` | `http://127.0.0.1:<backend port>` |
| `{convexSiteUrl}` | HTTP actions URL, `http://127.0.0.1:<site port>` |
| `{appPort}`, `{appUrl}` | App port and `http://localhost:<app port>` |
| `{s3Port}`, `{s3Endpoint}` | S3 port and `http://127.0.0.1:<s3 port>` |
| `{env.NAME}` | `NAME` from the project env file (empty if missing) |
| `{convexEnv.NAME}` | `NAME` from the local deployment's env vars (copied from cloud dev), else the env file. Use it for secrets the app and Convex must share. |
