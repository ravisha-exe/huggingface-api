# Hub Atlas — Hugging Face Public API

Independent, read-only public Hugging Face profile explorer. Enter a username and view public user metadata, model/dataset/Space counts, followers, community counts, membership links, recently updated projects, and browsable project details. No account login, import file, or credential required.

- Live: https://huggingfaceapi.devhubx.workers.dev/
- Developer guide: https://huggingfaceapi.devhubx.workers.dev/docs
- JSON API: https://huggingfaceapi.devhubx.workers.dev/api/v1

## Features

- Server-rendered responsive UI with profile overview and clickable repositories.
- Accurate Hub-reported public counts, names, dates, downloads, likes and available metadata. Null fields are displayed as unavailable, never invented.
- Model, dataset and Space lists with cursor pagination, recent/likes/downloads sorting where supported; actual public repo links and metadata views.
- Public official Hugging Face endpoints only, no scraping, no authentication forwarding, no private/gated contents.
- Independent sections fail gracefully if the upstream has partial errors. HTTP 400/404/429/502/504 and appropriate retry behavior.
- Bounded upstream reads, 6.5s request deadlines, five-minute successful sanitized result caching, native Worker rate limit (20 requests/minute per client IP). Hugging Face upstream quotas still apply.

## API

| Method & path | Description |
|---|---|
| GET /api/v1/health | Gateway health (not upstream readiness) |
| GET /api/v1/users/{username} | Public user overview |
| GET /api/v1/users/{username}/models | Paginated public models |
| GET /api/v1/users/{username}/datasets | Paginated public datasets |
| GET /api/v1/users/{username}/spaces | Paginated public Spaces |
| GET /api/v1/repos/{kind}/{owner}/{repo} | Public repository metadata |
| GET /api/v1/openapi.json | Lightweight endpoint specification |

API requests with Accept: application/json receive JSON; browser requests asking for HTML receive readable views or redirect to the explorer. Resource lists take limit=1–50, sort=recent|likes|downloads (no downloads for Spaces), cursor=opaque nextCursor from the previous result. Keep limit/sort/user consistent between pages. Response envelope: data, fetchedAt (UTC), source. Missing numeric values are null; download metrics are as reported by the Hub, not lifetime totals. Public profile counts may not equal independently fetched lists at all moments. No fabricated calendar or private data.

## Getting started

Node.js 24+; no runtime dependencies.

    npm run check
    npm test

Deploy with Cloudflare Workers using the supplied wrangler.jsonc configuration, in an account where you are authorized to create this Worker. The repo does not contain secrets.

Source API: [Hugging Face Hub API docs](https://huggingface.co/docs/hub/api) and [official OpenAPI reference](https://huggingface.co/.well-known/openapi.json). Hub Atlas is independent and not affiliated with Hugging Face. MIT © 2026 Ravisha Rathod.
