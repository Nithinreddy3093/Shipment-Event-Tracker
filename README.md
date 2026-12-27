# Shipment Event Tracker

A production-minded HTTP REST API for recording freight trip events in a strict sequence, enforcing idempotent retries, preventing duplicate gate register numbers across trips, exporting IST timelines as CSV, and controlling trip closure — paired with a lightweight React dashboard and Swagger UI.

- **Live Dashboard:** https://shipment-event-tracker.onrender.com
- **Live Swagger UI:** https://shipment-event-tracker.onrender.com/docs
- **Health Check:** https://shipment-event-tracker.onrender.com/health

*(Render free-tier instances sleep after ~15 minutes of inactivity; the first request after sleep takes ~30–60 seconds.)*

## Technology Stack

- **Runtime & Language:** Node.js 22, TypeScript
- **HTTP Framework:** Express.js
- **Database & ORM:** PostgreSQL 16, Prisma ORM 6
- **Validation:** Zod
- **Testing:** Jest, Supertest
- **API Docs:** OpenAPI 3.0 (`docs/openapi.yaml`) + Swagger UI (`/docs`)
- **Tooling:** Docker, Docker Compose, ESLint, Prettier

## Project Structure

```text
src/
  config/         # Environment config and Prisma client
  controllers/    # HTTP request/response handlers
  middleware/     # Zod validation and centralized error handling
  repositories/   # Prisma & raw SQL persistence layer (incl. row locks)
  routes/         # Express route definitions
  services/       # Business rules, transactions, and idempotency
  types/          # API response TypeScript interfaces
  utils/          # Time/IST helpers, CSV builder, SHA-256 hash, errors
  app.ts          # Express app wiring & Swagger UI
  server.ts       # HTTP server bootstrap & graceful shutdown
prisma/
  migrations/     # SQL migration with CHECK & partial/case-insensitive indexes
  schema.prisma   # Relational schema
  seed.ts         # Idempotent seed for the 7-event catalogue
tests/
  unit/           # Time/IST, CSV, hashing, and validator tests
  integration/    # Full API lifecycle & concurrency tests against PostgreSQL
docs/
  openapi.yaml    # OpenAPI 3.0 specification
```

## Quick Start (Docker — under 5 minutes)

**Prerequisites:** Docker and Docker Compose.

```bash
docker compose up --build
```

Docker Compose will:
1. Start PostgreSQL 16 and wait for it to become healthy.
2. Apply Prisma migrations (`prisma migrate deploy`).
3. Seed the fixed 7-event catalogue (`node dist/prisma/seed.js`).
4. Start the API at `http://localhost:3000`.

- **API Base URL:** `http://localhost:3000`
- **Web Dashboard:** `http://localhost:3000` (React + Vite UI built into `dashboard/dist` and served by Express)
- **Swagger UI:** `http://localhost:3000/docs`
- **OpenAPI JSON:** `http://localhost:3000/openapi.json`
- **Health Check:** `http://localhost:3000/health`

To stop and remove containers:

```bash
docker compose down
```

## Local Development Setup (without Docker for the API)

**Prerequisites:** Node.js >= 20, npm, and a running PostgreSQL instance.

1. Install dependencies:
   ```bash
   npm install
   ```
2. Configure environment variables:
   ```bash
   cp .env.example .env
   ```
   Update `DATABASE_URL` and `TEST_DATABASE_URL` in `.env` to match your PostgreSQL instance.
3. Run migrations and seed the event catalogue:
   ```bash
   npm run prisma:generate
   npm run db:setup
   ```
4. Start the development server:
   ```bash
   npm run dev
   ```
   For a production build:
   ```bash
   npm run build
   npm start
   ```

## Environment Variables

| Variable | Default | Description |
|---|---|---|
| `PORT` | `3000` | Port the HTTP server listens on |
| `NODE_ENV` | `development` | Runtime environment (`development`, `test`, `production`) |
| `DATABASE_URL` | — | PostgreSQL connection string for the API |
| `TEST_DATABASE_URL` | — | PostgreSQL connection string used by integration tests |
| `CLOCK_SKEW_MINUTES` | `2` | Maximum allowed future skew for `occurred_at` |
| `CORS_ORIGIN` | *(empty — same-origin)* | Optional comma-separated list of allowed browser origins |

Every HTTP response also includes an `X-Request-Id` header (echoed if provided and safe, otherwise generated) paired with single-line structured JSON request logs outside test runs.

## API Endpoints

| Method & Path | Description |
|---|---|
| `POST /trips` | Create a trip (`201`, `{ trip_id, status: "open" }`) |
| `GET /trips` | List trips with progress summary (optional dashboard helper route) |
| `POST /trips/:id/agreement` | Record trip agreement (`200`) |
| `POST /trips/:id/events` | Record an ordered shipment event (`201`, `{ event_id, recorded_at }`) |
| `GET /trips/:id/events` | List recorded events for a trip (UTC timestamps) |
| `GET /trips/:id/next-event` | Return the single next required event (`{ next: { code, name } }` or `{ next: null }`) |
| `GET /trips/:id/timeline.csv` | Download trip event timeline as RFC 4180 CSV with IST 12-hour AM/PM timestamps |
| `POST /trips/:id/close` | Close trip once events 1–6 and at least one `loading_completed` exist (`200` or `409`) |
| `GET /catalogue` | List all 7 events in fixed sequence order |
| `PUT /catalogue/:code` | Edit an event's display `name` or `active` flag (deactivating fixed-sequence events returns `409`) |
| `GET /health` | Operational health check (extra helper route) |

Optional header on `POST /trips/:id/events`: `X-Recorded-By` sets the actor recorded in `recorded_by` and displayed in the CSV export (defaults to `system`).

## Example `curl` Workflow

```bash
# 1. Inspect the event catalogue
curl http://localhost:3000/catalogue

# 2. Create a trip
curl -X POST http://localhost:3000/trips \
  -H "Content-Type: application/json" \
  -d '{"origin":"Mumbai","destination":"Bengaluru","planned_start":"2026-12-21T08:00:00+05:30"}'

# 3. Record the trip agreement (required before capacity_lock_confirmed)
curl -X POST http://localhost:3000/trips/1/agreement \
  -H "Content-Type: application/json" \
  -d '{"delivery_date":"2026-12-28","terms":"Standard SLA"}'

# 4. Record events in sequence (replace timestamps with recent ISO-8601 values)
curl -X POST http://localhost:3000/trips/1/events \
  -H "Content-Type: application/json" \
  -H "X-Recorded-By: ops-user" \
  -d '{"event_code":"demand_entry_recorded","occurred_at":"2026-12-21T10:30:00+05:30","request_id":"req-1"}'

# 5. Check the next required event
curl http://localhost:3000/trips/1/next-event

# 6. Export the timeline CSV (IST 12-hour format)
curl http://localhost:3000/trips/1/timeline.csv

# 7. Close the trip (after events 1-6 and at least one loading_completed)
curl -X POST http://localhost:3000/trips/1/close
```

## Running Tests & Quality Checks

```bash
# Unit tests (no database required)
npm run test:unit

# Integration & concurrency tests (requires PostgreSQL via TEST_DATABASE_URL or DATABASE_URL)
npm run test:integration

# Full test suite + coverage
npm run test:coverage

# Type checking, linting, formatting
npm run typecheck
npm run lint
npm run format:check
```

### What the Tests Cover

- **Unit tests (`tests/unit/`):** Strict ISO-8601 timezone parsing, calendar date validation, UTC ISO formatting, IST 12-hour AM/PM formatting (including midnight, noon, day rollover, and the PDF example `21 Dec 2026, 04:56 PM IST`), 2-minute clock skew boundaries, RFC 4180 CSV escaping, canonical SHA-256 idempotency hashing, and Zod validators.
- **Integration tests (`tests/integration/api.test.ts`):** Full trip/agreement/event lifecycle, strict event order, duplicate prevention, missing/invalid attributes, case-insensitive global `gate_register_no` uniqueness, agreement prerequisite for `capacity_lock_confirmed`, invalid/future/out-of-order/equal timestamps, repeated `loading_completed` with distinct and duplicate `occurrence_id`s, identical `request_id` retries (including across timezone offsets and after trip closure), `request_id` payload-mismatch conflicts, catalogue renames and deactivation rules, next-event calculation, premature and valid trip closure, closed-trip modification rejection, unknown trip/event handling, and IST CSV output.
- **Concurrency tests (`tests/integration/concurrency.test.ts`):** Concurrent identical `request_id` retries, concurrent duplicate non-repeatable events, racing step 1 vs step 2 submissions, cross-trip `gate_register_no` races, cross-trip `request_id` races, concurrent valid `loading_completed` submissions with distinct `occurrence_id`s, and concurrent close requests.

## Dashboard Development

The optional React dashboard lives in `dashboard/` and consumes the live API (zero hardcoded data):

```bash
cd dashboard
npm install
npm run build   # Builds static bundle into dashboard/dist, served by Express at /
npm run dev     # Optional hot-reload dev server at http://localhost:5173 (proxies API to :3000)
```

## Deploying Live (Render Blueprint)

A single-service Blueprint is included at [`render.yaml`](./render.yaml) (Docker web service + managed PostgreSQL 16 database):

1. Push this repository to GitHub.
2. In [Render](https://dashboard.render.com), click **New + → Blueprint**.
3. Select your `Shipment-Event-Tracker` repository and click **Apply**.
4. Render provisions PostgreSQL, sets `DATABASE_URL`, builds both the React dashboard and Express API, runs `prisma migrate deploy` + `seed.js`, and exposes one public URL serving:
   - `/` — Live React dashboard
   - `/docs` — Swagger UI
   - `/trips`, `/catalogue`, `/health` — REST API

## Design Decisions & Assumptions

See [NOTES.md](./NOTES.md) for implementation assumptions, the `capacity_lock_confirmed` PDF line-wrap note, product-owner questions, known limitations, future roadmap, and AI usage notes.
