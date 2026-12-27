# ReleaseCheck — Full-Stack GraphQL Release Checklist Tool

**ReleaseCheck** is a single-page web application that helps engineering teams track software releases through a fixed 7-step release checklist. Release status (`planned`, `ongoing`, or `done`) is never set manually—it is automatically computed from the completed steps.

- **Single repository (npm workspaces monorepo):** shared domain package (`@releasecheck/shared`), GraphQL API (`@releasecheck/api`), responsive React SPA (`@releasecheck/web`), and load-testing suite (`loadtest/`).
- **Database:** PostgreSQL 16 (`pg` for production/Docker/cloud) with an optional zero-daemon embedded PostgreSQL adapter (`@electric-sql/pglite`) executing identical PostgreSQL SQL for tests and offline local benchmarks.
- **API:** GraphQL via Fastify 5 + Mercurius 16 (`jit: 1`), plus `/health`, `/ready`, and `/metrics`.
- **Docker & Cloud Ready:** Multi-stage `Dockerfile`, `docker-compose.yaml`, and one-click `render.yaml` blueprint.

---

## Features

- View all releases sorted by date and time (newest first, displayed in the viewer's local timezone) with auto-computed status badge (`Planned` / `Ongoing` / `Done` + `X/7` counter)
- Create a new release with **name**, **date & time** (`datetime-local` stored as `TIMESTAMPTZ`), optional **additional remarks / tasks**, and optional initial checklist steps
- Check / uncheck the 7 fixed release steps with immediate atomic persistence and optimistic UI updates
- Update release name, date & time, and additional remarks / tasks
- Delete a release with a confirmation dialog (from either the list view or the detail editor)
- Fully responsive layout (table view on desktop, stacked card rows on mobile) matching the ReleaseCheck mockup

---

## Architecture & Repository Layout

```text
.
├── packages/shared/       # @releasecheck/shared — single source of truth for steps, bitmasks, status & validation
├── apps/api/              # @releasecheck/api — Fastify 5 + Mercurius JIT GraphQL API, Postgres adapters, LRU cache
├── apps/web/              # @releasecheck/web — React 19 + Vite + TypeScript SPA
├── loadtest/              # Reproducible HTTP keep-alive ramp stress tester & saved JSON/Markdown reports
│   └── results/           # v1-baseline.json -> v4-final.json + comparison.md
├── Dockerfile             # Multi-stage production build (API + built SPA in one container)
├── docker-compose.yaml    # Local PostgreSQL 16 + ReleaseCheck API
├── render.yaml            # Render blueprint (Docker Web Service + Managed PostgreSQL)
└── .env.example           # Environment variable reference
```

---

## Design Decisions

1. **Shared Domain Monorepo (`@releasecheck/shared`)**
   The 7 checklist steps, bitmask helpers, auto-status rules (`0 -> planned`, `1..6 -> ongoing`, `7 -> done`), date normalization/display formatting, and input validation live in one package consumed by both backend and frontend. Zero duplicated business logic.

2. **Compact `SMALLINT` Bitmask + Atomic Bitwise SQL (v2)**
   Instead of storing completed steps in a separate join table or variable-length `JSONB` array (as in `v1.0-baseline`), all 7 step booleans pack into a 2-byte `SMALLINT` column (`0..127`) protected by a `CHECK` constraint:
   - Check step `id`: `completed_steps = (completed_steps | $2::smallint)`
   - Uncheck step `id`: `completed_steps = (completed_steps & $2::smallint)`
   - This eliminates race conditions under concurrent toggles and cuts toggle DB work from 2 roundtrips (`SELECT` + `UPDATE`) to 1 atomic `UPDATE ... RETURNING`.
   - An idempotent startup migration converts any legacy `JSONB` column to `SMALLINT` automatically.

3. **Composite B-Tree Index & Explicit Column Projection (v2)**
   `idx_releases_date_desc (release_date DESC, created_at DESC)` allows PostgreSQL to return releases pre-sorted without JS sorting, and named prepared statements avoid repeated query planning in `node-postgres`.

4. **Fastify 5 + Mercurius JIT GraphQL Engine (v3)**
   `v1` and `v2` proved that on single-node throughput, Express + uncompiled `graphql-js` (`graphql-http`) CPU overhead dominated request latency. Switching to Fastify + Mercurius with `jit: 1` compiles repeated GraphQL operations into native JS functions after the first execution. `queryDepth: 5` defends against abusive nested queries, and `@fastify/compress` enables brotli/gzip/deflate for responses ≥ 1 KB.

5. **Bounded LRU + TTL Cache with Single-Flight Coalescing (v3)**
   Read queries (`releases`, `release(id)`) pass through `SingleFlightLRUCache`:
   - Concurrent cache misses for the same key share **one** database query promise (preventing cache stampedes under burst traffic).
   - A generation counter prevents slow pre-mutation reads from writing stale data back after an invalidation occurs mid-flight.
   - Every write mutation (`createRelease`, `updateRelease`, `toggleReleaseStep`, `deleteRelease`) immediately invalidates the cache so clients always read fresh state after writes.

6. **Database Adapter Abstraction (`pg` + `@electric-sql/pglite`)**
   Production and Docker run `pg` (`node-postgres` pool with `max: 25`, timeouts, and `keepAlive`). Tests and local daemon-free benchmarks run `@electric-sql/pglite` (real PostgreSQL compiled to WASM) using the exact same SQL queries.

7. **Production Hardening & Single-Container Deployment (v4 → v4.2)**
   - **Full `TIMESTAMPTZ` datetime (`v4.2`):** Stores exact release instants in PostgreSQL `TIMESTAMPTZ` with `<input type="datetime-local">` in the UI (displayed in the viewer's local timezone), while staying backward-compatible with `YYYY-MM-DD` API inputs and auto-migrating legacy `DATE` columns on startup.
   - **Static SPA serving:** When `SERVE_STATIC=true` (default in production/Docker), Fastify serves `apps/web/dist` with SPA fallback to `index.html`, so UI and GraphQL API deploy together on one URL with zero CORS friction. Standalone frontend hosting also works by setting `VITE_GRAPHQL_URL`.
   - **Zero-overhead backpressure guard (`v4.2`):** Samples `monitorEventLoopDelay` every `250ms` into a plain float checked by a synchronous Fastify `onRequest` hook (no per-request Promise allocation or native histogram call). Returns HTTP `503` + `Retry-After: 1` when mean lag exceeds `EVENT_LOOP_LAG_LIMIT_MS` (default `1000ms`), recovering full `v3` peak throughput while protecting against overload.
   - **GraphQL error masking & non-root container (`v4.2`):** Unexpected resolver/database errors are masked to `INTERNAL_SERVER_ERROR` (only `BAD_USER_INPUT`, `NOT_FOUND`, and `SERVICE_UNAVAILABLE` pass through), and the production Alpine container runs as non-root `USER node`.
   - **Graceful shutdown & optional clustering:** Handles `SIGINT`/`SIGTERM` cleanly and supports multi-worker clustering via `WORKERS=auto` or an integer > 1 when using PostgreSQL (`pg`).

---

## Database Schema (PostgreSQL)

```sql
CREATE TABLE IF NOT EXISTS releases (
  id              UUID PRIMARY KEY,
  name            VARCHAR(160) NOT NULL,
  release_date    TIMESTAMPTZ NOT NULL,
  additional_info TEXT,
  completed_steps SMALLINT NOT NULL DEFAULT 0 CHECK (completed_steps >= 0 AND completed_steps <= 127),
  created_at      TIMESTAMPTZ NOT NULL DEFAULT NOW(),
  updated_at      TIMESTAMPTZ NOT NULL DEFAULT NOW()
);

CREATE INDEX IF NOT EXISTS idx_releases_date_desc
  ON releases (release_date DESC, created_at DESC);
```

### Bitmask Step Mapping (`completed_steps`)

| Bit (`1 << id`) | Step ID | Key | Label |
| ---: | ---: | :--- | :--- |
| `1` | `0` | `prs_merged` | All relevant GitHub pull requests have been merged |
| `2` | `1` | `changelog_updated` | CHANGELOG.md files have been updated |
| `4` | `2` | `tests_passing` | All tests are passing |
| `8` | `3` | `github_release_created` | Releases in Github created |
| `16` | `4` | `deployed_demo` | Deployed in demo |
| `32` | `5` | `tested_demo` | Tested thoroughly in demo |
| `64` | `6` | `deployed_production` | Deployed in production |

Status derivation: `0` -> `planned`, `1..126` -> `ongoing`, `127` -> `done`.

---

## API Reference

### Operational REST Endpoints

| Method | Path | Description |
| :--- | :--- | :--- |
| `GET` | `/health` | Liveness probe (`status`, `version`, `driver`) |
| `GET` | `/ready` | Readiness probe executing `SELECT 1` against PostgreSQL |
| `GET` | `/metrics` | Runtime uptime, RSS/heap MB, event-loop lag (mean/p99), and cache hit/miss/coalesced counters |

### GraphQL Endpoint

`POST /graphql` *(GraphiQL playground enabled when `NODE_ENV !== 'production'` at `GET /graphiql`)*

#### Queries
- `releases: [Release!]!` — List all releases ordered by date descending, then creation time descending
- `release(id: ID!): Release` — Fetch a single release by UUID (returns `null` if not found)
- `stepDefinitions: [StepDefinition!]!` — Fetch the 7 canonical step definitions

#### Mutations
- `createRelease(input: CreateReleaseInput!): Release!` — Create a release (`name`, `date` ISO-8601 datetime or `YYYY-MM-DD`, optional `additionalInfo`, optional `completedStepIds`)
- `updateRelease(id: ID!, input: UpdateReleaseInput!): Release` — Partial atomic update (preserves omitted fields; explicit `null` clears `additionalInfo`)
- `toggleReleaseStep(input: ToggleReleaseStepInput!): Release` — Atomically set or clear a single step bit (`releaseId`, `stepId` `0..6`, `completed`)
- `deleteRelease(id: ID!): Boolean!` — Delete a release by ID

#### Example `curl` Calls

```bash
# List releases
curl -X POST http://localhost:4000/graphql \
  -H "Content-Type: application/json" \
  -d '{"query":"query { releases { id name date status completedCount totalSteps additionalInfo } }"}'

# Create a release
curl -X POST http://localhost:4000/graphql \
  -H "Content-Type: application/json" \
  -d '{"query":"mutation($input: CreateReleaseInput!) { createRelease(input: $input) { id name date status completedMask } }","variables":{"input":{"name":"Version 1.2.0","date":"2026-12-27T14:30:00.000Z","additionalInfo":"Release notes"}}}'

# Toggle step 0 ON (atomic bitmask update)
curl -X POST http://localhost:4000/graphql \
  -H "Content-Type: application/json" \
  -d '{"query":"mutation($input: ToggleReleaseStepInput!) { toggleReleaseStep(input: $input) { id status completedCount completedMask } }","variables":{"input":{"releaseId":"<RELEASE_ID>","stepId":0,"completed":true}}}'

# Delete a release
curl -X POST http://localhost:4000/graphql \
  -H "Content-Type: application/json" \
  -d '{"query":"mutation($id: ID!) { deleteRelease(id: $id) }","variables":{"id":"<RELEASE_ID>"}}'
```

---

## Running Locally

### Option 1: Docker Compose (Recommended — Full PostgreSQL 16 + Built SPA)

```bash
docker compose up --build
```

Open `http://localhost:4000` (API at `http://localhost:4000/graphql`).

### Option 2: Local Node.js (Zero-Daemon Mode with Embedded PostgreSQL)

Requires Node.js `>= 20`.

```bash
npm install
npm run build

# Terminal 1 — Start API with embedded PostgreSQL (PGlite)
# PowerShell:
$env:DB_DRIVER="pglite"; $env:DATABASE_URL="pglite://memory"; npm start
# macOS/Linux:
DB_DRIVER=pglite DATABASE_URL=pglite://memory npm start

# Terminal 2 — Start Vite dev server (proxies /graphql to localhost:4000)
npm run dev:web
```

Open `http://localhost:5173`. To use an external PostgreSQL server instead, copy `.env.example` to `.env`, set `DB_DRIVER=pg` and `DATABASE_URL`.

---

## Automated Tests

```bash
npm test
```

Runs Vitest suites across all 3 workspaces (**12 tests total**):
- `@releasecheck/shared` (4 tests): step definitions, bitmask conversions, status computation, ISO-8601 datetime & input validation
- `@releasecheck/api` (5 tests): full GraphQL CRUD + `TIMESTAMPTZ` round-trip + status transitions, validation & `/health`/`/ready`/`/metrics`, single-flight LRU cache coalescing & invalidation, legacy `JSONB`→`SMALLINT` and `DATE`→`TIMESTAMPTZ` migrations, internal GraphQL error masking
- `@releasecheck/web` (3 tests): release list + editor navigation & step toggle, create release flow, delete confirmation modal

---

## Stress Testing & Optimization Benchmarks

Every iteration is tagged in Git and measured identically using `loadtest/run-local-bench.mjs` (`1500ms` request timeout, `3s` per concurrency tier from `10` to `1000` concurrent users) against **both** real PostgreSQL 16 (Docker TCP) and embedded PGlite (zero-daemon local mode).

> **Health SLA:** A tier is **healthy** when error rate ≤ 1% **and** p95 latency ≤ 500ms. `OK RPS` counts only successful HTTP 2xx non-error GraphQL responses.

### Primary Benchmark: PostgreSQL 16 (Docker TCP, `driver=pg`, Node `v24.18.0`)

| Git Tag / Version | Mixed OK Peak RPS | Mixed Gain | Mixed Max Healthy CC | Mixed Breaking Point | Read OK Peak RPS | Read Gain | Read Max Healthy CC | Read Breaking Point |
| :--- | ---: | ---: | ---: | :--- | ---: | ---: | ---: | :--- |
| `v1.0-baseline` | 774.0 | 1.00× | 200 CC | 350 CC (p95 778.68ms) | 738.2 | 1.00× | 200 CC | 350 CC (p95 504.63ms) |
| `v2.0-db-optimized` | 762.5 | 0.99× | 200 CC | 350 CC (p95 522.01ms) | 654.1 | 0.89× | 200 CC | 350 CC (p95 689.9ms) |
| `v3.0-jit-and-cache` | 4844.4 | 6.26× | 1000 CC | > 1000 CC (none) | 5092.2 | 6.90× | 1000 CC | > 1000 CC (none) |
| `v4.2-final` | 4728.1 | 6.11× | 1000 CC | > 1000 CC (none) | 5295.8 | 7.17× | 1000 CC | > 1000 CC (none) |

### Secondary Benchmark: Embedded PGlite (`driver=pglite`, Node `v24.18.0`)

| Git Tag / Version | Mixed OK Peak RPS | Mixed Gain | Mixed Max Healthy CC | Mixed Breaking Point | Read OK Peak RPS | Read Gain | Read Max Healthy CC | Read Breaking Point |
| :--- | ---: | ---: | ---: | :--- | ---: | ---: | ---: | :--- |
| `v1.0-baseline` | 413.2 | 1.00× | 100 CC | 200 CC (p95 1048.73ms) | 404.1 | 1.00× | 100 CC | 200 CC (p95 589.43ms) |
| `v2.0-db-optimized` | 378.0 | 0.91× | 100 CC | 200 CC (err 3.28%) | 390.8 | 0.97× | 100 CC | 200 CC (p95 611.09ms) |
| `v3.0-jit-and-cache` | 1759.8 | 4.26× | 500 CC | 750 CC (err 18.13%) | 5021.5 | 12.43× | 1000 CC | > 1000 CC (none) |
| `v4.2-final` | 1842.1 | 4.46× | 500 CC | 750 CC (err 13.65%) | 5135.2 | 12.71× | 1000 CC | > 1000 CC (none) |

**Key takeaway:**
- On **real PostgreSQL 16**, `v2` (`SMALLINT` bitmask, atomic single-roundtrip bitwise SQL, composite index, `pg.Pool max: 25`) cut mixed p95 tail latency at 350–500 CC by **33%** (`778.68 → 522.01ms` at 350 CC, `1117.49 → 742.96ms` at 500 CC) and reduced timeouts at 750 CC by **79%** (`331 → 70`), while throughput remained capped at `~762 req/s` by **Express + uncompiled `graphql-js` CPU cost**.
- `v3` addressed the actual CPU/read bottleneck (Fastify 5 + Mercurius `jit: 1` + `SingleFlightLRUCache` + compression), jumping mixed peak OK RPS **6.26×** (`774.0 → 4844.4 req/s`) with **zero errors and zero timeouts through 1,000 concurrent users**.
- `v4.2-final` replaced the `v4.0` per-request `async` lag check with a **250ms-sampled synchronous check** and added `TIMESTAMPTZ` datetime, GraphQL error masking, and non-root `USER node` — making the final build **both the safest and fastest**: **4728.1 OK RPS mixed (6.11×)** and **5295.8 OK RPS read (7.17×)** with **1,000+ healthy CC and zero timeouts** on PostgreSQL 16 (and **1842.1 / 5135.2 OK RPS** on embedded PGlite).
- **Docker verification:** `docker compose up --build` runs `releasecheck-postgres` (`postgres:16-alpine`) and `releasecheck-api` as non-root `USER node` (`~82.6 MB RSS`, `~20.1 MB heapUsed`, zero runtime npm vulnerabilities), serving the SPA, `/health`, `/ready`, `/metrics`, and full `TIMESTAMPTZ` GraphQL CRUD on `http://localhost:4000`.

Full per-tier breakdowns for both databases: [`loadtest/results/comparison.md`](loadtest/results/comparison.md).

### Re-Running Benchmarks Against Docker or a Deployed URL

```bash
# Local benchmark (spawns server, benchmarks, saves JSON)
npm run stress:local -- --label my-run --out loadtest/results/my-run.json

# Against Docker or a live deployed URL
npm run stress -- --url https://your-deployed-app.onrender.com/graphql --label prod-mixed --workload mixed
npm run stress -- --url https://your-deployed-app.onrender.com/graphql --label prod-read --workload read

# Regenerate comparison markdown
npm run stress:report
```

---

## Online Deployment Guide

### Option A: Render One-Click Blueprint (Recommended)

This repository includes `render.yaml` configuring a Docker Web Service (serving both the SPA and GraphQL API) and a managed PostgreSQL database.

1. Push this repository (including Git tags: `git push -u origin main --tags`) to GitHub.
2. In Render, click **New -> Blueprint** and select your GitHub repository.
3. Render automatically provisions `releasecheck-db` (PostgreSQL) and `releasecheck` (Docker web service using `Dockerfile`), sets `DATABASE_URL`, `PG_SSL=true`, `SERVE_STATIC=true`, and health-checks `/health`.

### Option B: Split Deployment (Vercel Frontend + Render/Neon Backend)

- Deploy `apps/api` using `Dockerfile` (with `SERVE_STATIC=false`, `CORS_ORIGIN=https://<your-vercel-app>.vercel.app`, and `DATABASE_URL` pointing to Neon/Supabase/Render Postgres).
- Deploy `apps/web` to Vercel with root directory `apps/web` and env var `VITE_GRAPHQL_URL=https://<your-api-domain>/graphql`.

---

## Demo Video Checklist (2–5 Minutes, Ideal 3–4 Min)

1. Show your **face** on camera and speak in **English** while screen-sharing the deployed link + terminal.
2. Demonstrate the live UI (list, create, check/uncheck steps showing auto-status transition `Planned -> Ongoing -> Done`, edit notes, delete) and send a live GraphQL `curl` request to the deployed URL.
3. **Mandatory 3 points:**
   - **Initial breaking point (`v1.0-baseline`):** Show `loadtest/results/v1-baseline-pg.json` (and `v1-baseline.json`) — on PostgreSQL 16 it degrades at **350 CC** (`p95 778.68ms` mixed, `504.63ms` read) and drops requests heavily at **750–1000 CC** (`24.89%` mixed / `58.96%` read error rate, `1522` read timeouts).
   - **Optimizations explored & applied:** Explain how `v2` (SMALLINT bitmask, atomic bitwise SQL, composite index, pool=25) cut mixed p95 tail latency by **33%** at 350–500 CC and timeouts at 750 CC by **79%**, yet profiling showed Express + uncompiled `graphql-js` was the ceiling — motivating `v3` (Fastify + Mercurius JIT + single-flight LRU cache + compression) and `v4.2` (250ms-sampled zero-overhead backpressure guard, `TIMESTAMPTZ` datetime, error masking, non-root `USER node`, static SPA serving, Docker Compose).
   - **Final delta (`v4.2-final`):** Show **6.11×** mixed throughput (`774.0 → 4728.1 OK RPS`, `200 → 1000+ healthy CC`, 0 timeouts) and **7.17×** read throughput (`738.2 → 5295.8 OK RPS`, `200 → 1000+ healthy CC`, 0 timeouts) on real PostgreSQL 16.

---

## Git Version History (Easy Diffs)

```bash
git log --oneline --decorate
git diff v1.0-baseline..v2.0-db-optimized --stat
git diff v2.0-db-optimized..v3.0-jit-and-cache --stat
git diff v3.0-jit-and-cache..v4.0-final --stat
```
