# Engineering Notes — Shipment Event Tracker

## 1. Key Implementation Assumptions

1. **Event code `capacity_lock_confirmed` (PDF table line-wrap discrepancy):**
   - In `ShipmentEventTracker-Case-Study.pdf` (page 1), the narrow `Code` column visually wraps row 4 across two lines: `capacity_lock_confirm` / `ed`. Text extractors and OCR sometimes read only `capacity_lock_confirm`.
   - Rule 5 on page 2 clearly spells the event code as `capacity_lock_confirmed`.
   - I inspected the rendered page image and used **`capacity_lock_confirmed`** as the single canonical code across the database seed, API, tests, and OpenAPI documentation.

2. **Closed trips are immutable:**
   - Once `POST /trips/:id/close` succeeds, new events and agreements are rejected with HTTP `409`.
   - **Exception for idempotent retries:** If a client retries an *already recorded* `request_id` with an identical payload after the trip was closed, the API returns the original `{ event_id, recorded_at }` (`201`). Checking idempotency before the closed-trip guard ensures safe retries after network timeouts.

3. **Duplicate `request_id` handling (Rule 6):**
   - `request_id` is unique globally across all trips.
   - Each event with a `request_id` stores a deterministic SHA-256 hash of `{ trip_id, event_code, occurred_at (UTC ISO), canonicalized attributes, occurrence_id }`.
   - Identical retry (even if `occurred_at` uses a different timezone offset for the same UTC instant, or attribute keys are reordered) returns HTTP `201` with the original `{ event_id, recorded_at }`.
   - Reusing the same `request_id` with a different payload or a different trip returns HTTP `409` with a plain-English error message.

4. **HTTP status codes (Rule 10):**
   - `400`: Malformed JSON, invalid path ID syntax (non-positive integer), missing/invalid field types, malformed or timezone-naive timestamps, invalid calendar dates, unknown `event_code` on `POST /trips/:id/events`, missing required event attributes, missing `occurrence_id` for `loading_completed`, or passing `occurrence_id` for a non-repeatable event.
   - `404`: Unknown trip ID, unknown catalogue code, or unknown route.
   - `409`: Business-rule conflicts (out-of-order event, duplicate event, duplicate `occurrence_id`, missing agreement, `occurred_at` > 2 minutes in future, `occurred_at` earlier than previous event, duplicate `gate_register_no`, `request_id` reused with different payload, deactivating a fixed-sequence catalogue event, recording a deactivated event, premature close, double close, duplicate agreement, or modifying a closed trip).
   - Every error response returns strictly `{ "error": "..." }` in plain English with no internal error codes or stack traces.

5. **`gate_register_no` uniqueness:**
   - Stored trimmed in a dedicated column `gate_register_no` with both a standard unique constraint and a PostgreSQL case-insensitive partial unique index (`LOWER(gate_register_no) WHERE gate_register_no IS NOT NULL`), so `"GR-1001"` and `"gr-1001"` cannot both be claimed across trips.

6. **Next-event calculation for repeatable `loading_completed`:**
   - `GET /trips/:id/next-event` returns the first event in sequence order (1–7) not yet recorded on the trip.
   - Once events 1–6 and *at least one* `loading_completed` event exist, `GET /trips/:id/next-event` returns `{ "next": null }` because the trip has no remaining required events and is eligible to close. Additional `loading_completed` events with new `occurrence_id`s may still be recorded while the trip remains open.

7. **Catalogue deactivation rule (Rule 7 ambiguity):**
   - Rule 7 states: *"An event cannot be deactivated while it is part of the fixed sequence (409 with a clear message). A deactivated event cannot be recorded."*
   - All 7 seeded events have `is_fixed_sequence = true`, so `PUT /catalogue/:code` with `{ "active": false }` returns `409`.
   - The second sentence is still enforced during `POST /trips/:id/events`: if an event's `active` column is `false` in the database (for example, flipped by an admin script or for future non-sequence optional events), recording it is refused with `409`.

8. **CSV `Recorded By` field:**
   - The specification does not define authentication or user accounts.
   - `POST /trips/:id/events` accepts an optional `X-Recorded-By` header (trimmed, max 100 chars) and defaults to `"system"`.

9. **Agreement uniqueness:**
   - `POST /trips/:id/agreement` creates one immutable agreement per trip (`trip_id` unique). Attempting to submit a second agreement returns `409` so legal terms cannot silently change after capacity lock.

10. **Previous event timestamp check:**
    - Compared against the latest recorded event on the trip (`ORDER BY occurred_at DESC, id DESC`). Equal timestamps are allowed.
    - All timestamps are validated to require an explicit timezone offset (`Z` or `±HH:MM`) and are stored in UTC (`TIMESTAMPTZ`).

## 2. Questions for the Product Owner

1. **Multiple agreements / amendments:** Should a trip allow updating or amending its agreement (for example, if delivery dates or detention terms change after `carrier_selected` but before or after `capacity_lock_confirmed`)? If so, should we keep an audit history of agreement versions?
2. **`next-event` after the first `loading_completed`:** When events 1–6 and one `loading_completed` have been recorded on an open trip, should `GET /trips/:id/next-event` return `{ next: null }` (ready to close) or continue returning `loading_completed` until the trip is explicitly closed?
3. **`gate_register_no` reuse scope:** Is `gate_register_no` unique forever across all trips (including closed trips), or only across active/open trips, or scoped per plant/warehouse gate and financial year?
4. **Catalogue deactivation vs optional events:** Since all 7 events are currently part of the fixed sequence and cannot be deactivated, when would an event ever be deactivated in practice? Are there plans for optional/custom events outside the fixed sequence?
5. **Reopening closed trips and corrections:** What is the operational workflow if a dispatcher records a typo (wrong `vehicle_no`, `quantity`, or `occurred_at`) or closes a trip prematurely? Should there be a compensating correction/amendment event or an authorized reopen action?
6. **CSV `Recorded By` and timezone handling:** Once authentication is added, should `Recorded By` capture a user ID, email, or display name? Also, should CSV export always stay in IST (`Asia/Kolkata`) or support a requested timezone parameter?

## 3. Known Limitations

- **No authentication or RBAC:** Any caller can create trips, edit the catalogue, record events, and supply `X-Recorded-By`.
- **Single-database monolith:** No background job queue, metrics, or distributed tracing. Appropriate for this problem size, though production deployment would add structured logging (e.g., Pino) and request correlation IDs.
- **No pagination on `GET /trips/:id/events` or `GET /trips`:** Each trip typically has 7 to a few dozen events (including repeated loads), so returning the full list is fine today.
- **Dashboard helper route `GET /trips`:** Added solely so the optional React dashboard can display real trips from PostgreSQL; all 9 assignment routes and business rules remain unchanged.
- **No CSV formula-injection prefixing:** Standard RFC 4180 quoting is used. If untrusted user input were allowed into `Recorded By` or catalogue names in a spreadsheet-heavy workflow, prefixing leading `=`, `+`, `-`, `@` characters should be evaluated.

## 4. What I Would Build Next

1. **Authentication & authorization** (JWT/OIDC with roles such as dispatcher, gate operator, and admin) and automatic `recorded_by` attribution from the authenticated identity.
2. **Audit log table** tracking catalogue renames, agreement amendments, and rejected state transitions for compliance review.
3. **Structured logging & request IDs** (e.g., Pino) plus Prometheus/OpenTelemetry metrics.
4. **Trip listing and filtering** (`GET /trips?status=open&origin=...`) with cursor pagination.
5. **Optional minimal React dashboard** consuming the live REST API to display trip progress, next allowed event, timeline history, closure state, and CSV downloads.
6. **Database backup and CI pipeline** (GitHub Actions running `lint`, `typecheck`, `test:coverage` against a PostgreSQL service container, and `docker build`).

## 5. AI Usage Note

- **Tools used:** Antigravity coding assistant (Gemini Helium High) for architecture planning, code drafting, test authoring, and OpenAPI documentation.
- **Local verification:** Real PostgreSQL tests were executed locally using an ephemeral `embedded-postgres` runner outside the repository because Docker Desktop and PostgreSQL were not pre-installed on this Windows workstation. *(Note: `docker compose up --build` is provided in `Dockerfile` and `docker-compose.yml` for standard containerized startup.)*

### Two Concrete Issues Found and Corrected During Development

1. **Issue 1 — Event code `capacity_lock_confirm` vs `capacity_lock_confirmed`:**
   - **What happened:** The OCR text extracted from page 1 of the PDF (and the initial brief derived from it) listed the fourth event code as `capacity_lock_confirm`, while Rule 5 on page 2 referenced `capacity_lock_confirmed`.
   - **How I noticed it:** I inspected the rendered screenshot of page 1 directly and saw that the narrow table column wrapped `capacity_lock_confirmed` across two lines (`capacity_lock_confirm` on line 1, `ed` on line 2).
   - **How I fixed it:** Used `capacity_lock_confirmed` consistently as the canonical code across `prisma/seed.ts`, business logic, tests, and `docs/openapi.yaml`, and documented the OCR line-wrap discrepancy in this file.

2. **Issue 2 — Express/Zod TypeScript typing and Jest config without `ts-node`:**
   - **What happened:** Initial generated configuration had `@types/express@^5` paired with `express@^4.21.2`, typed `validateBody`/`validateParams` with `ZodSchema<T>` (which fails TypeScript checks for schemas using `.transform(...)` because `_input` is `string` while `_output` is `Date`/`number`), and created `jest.config.ts` even though `ts-node` was not installed.
   - **How I noticed it:** During `npm run typecheck` and `npm run test:unit`, TypeScript flagged incompatible `_input`/`_output` types on `createTripSchema`, `createAgreementSchema`, `recordEventSchema`, and `tripIdParamSchema`, and Jest failed trying to load `ts-node`.
   - **How I fixed it:** Pinned `@types/express` to `^4.17.21`, updated `validateBody`/`validateParams` to accept `ZodTypeAny`, and switched `jest.config.ts` to `jest.config.cjs` so the test suite runs cleanly without adding an unnecessary `ts-node` dependency.
