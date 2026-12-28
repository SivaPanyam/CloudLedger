# CloudLedger Technical Interview Preparation

## Part 1: Concise Technical Overview of the Implementation

CloudLedger is a full-stack TypeScript MERN FinOps platform structured as an npm workspaces monorepo (`client/`, `server/`, `scripts/`):

- **Core Invariant 1 — Accounting Separation:** **Actual Expenditure** (`Expense` collection) and **Estimated Monthly Resource Cost** (`CloudResource` collection) are stored, aggregated, and rendered separately. Registering or modifying cloud resources never creates expenses or triggers budget alerts.
- **Core Invariant 2 — Minor-Unit INR Integer Math:** All currency values are stored as safe integers in **paise** (`1 INR = 100 paise`, capped at `MAX_SINGLE_AMOUNT_MINOR = 100_000_000_000`) and parsed/divided using `BigInt` (`parseRupeesToMinor`, `halfUpDivideBigInt`) to prevent IEEE-754 float drift.
- **Core Invariant 3 — IST (`Asia/Kolkata`, `+05:30`) Boundaries:** Every calendar date (`YYYY-MM-DD`) and billing month (`YYYY-MM`) is derived with `IST_OFFSET_MS = 330 * 60 * 1000` (`server/src/domain/dates.ts`), ensuring identical month cutoffs across developer laptops, CI containers, and production servers.
- **Backend Architecture (`server/`):** Express 5 REST API (`/api/v1`) using Helmet, CORS, Pino secret-redacting logging, `express-rate-limit`, `sanitizeBody`, Zod 4 validation, `HttpOnly` HS256 JWT cookies (`cl_auth`), `tokenVersion` revocation, double-submit CSRF (`cl_csrf` + `X-CSRF-Token`), pure `domain/` engines, and 8 Mongoose 9 collections.
- **Frontend Architecture (`client/`):** React 19 + Vite 6 + Tailwind CSS v4 + React Router 7 + TanStack Query v5 + React Hook Form 7 + Zod 4 + Recharts 2. `client/src/lib/api.ts` sends `credentials: 'include'`, attaches `X-CSRF-Token`, and transparently retries once via `GET /api/v1/auth/csrf` if a CSRF token is missing or stale.

---

## Part 2: 28 Likely Technical Interview Questions & Grounded Answers

### 1. Why did you choose the MERN stack with TypeScript for a FinOps cost-ledger?
MongoDB + Mongoose 9 models heterogeneous cloud metadata cleanly (resource tags, variable CSV error payloads in `ImportBatch`, flexible `ActivityLog.metadata`) while supporting multi-stage aggregation pipelines (`$facet`, `$group`) for monthly rollups. Paired with TypeScript `strict: true` and Zod 4 across Express 5 and React 19, we get end-to-end type safety, fast iteration in a single-language monorepo, and same-origin production serving from Express (`client/dist`).

### 2. How is the codebase structured, and why isolate `server/src/domain/`?
`server/src/` is layered into `routes/` (HTTP routing & validation wiring), `services/` (orchestration, MongoDB queries, activity logging), `models/` (Mongoose 9 schemas/indexes), `middleware/` (auth, CSRF, sanitization, rate limiting, errors), and `domain/` (`money.ts`, `dates.ts`, `budget.ts`, `forecast.ts`, `optimization.ts`, `csv.ts`). Keeping `domain/` 100% pure TypeScript with zero Express or Mongoose imports lets us unit-test all financial math, IST boundaries, forecast projections, and CSV rules in milliseconds (`29` unit tests across `6` files) without mocking a database.

### 3. How does the React 19 frontend manage server state, caching, and forms?
Server state uses **TanStack Query v5** with centralized cache key factories (`client/src/lib/queryKeys.ts`) so mutations (e.g., creating an expense or acknowledging an alert) invalidate affected summary, list, budget, alert, and activity queries consistently. Forms use **React Hook Form 7** with `@hookform/resolvers` + **Zod 4** (`client/src/lib/money.ts` `parseRupeesToMinor`) so invalid rupee strings or >72-byte passwords fail fast in the UI before hitting the API.

### 4. What does Express 5 change in your middleware and error-handling lifecycle?
In Express 5, rejected promises inside `async` route handlers automatically forward to the global `errorHandler` middleware (`server/src/middleware/errorHandler.ts`) without wrapping every handler in `asyncHandler`. Express 5 also uses updated `path-to-regexp` wildcard syntax, which is why our production SPA fallback uses `app.get('/{*splat}', ...)` after an explicit `/api` JSON 404 handler (`app.ts`).

### 5. How are Mongoose 9 schemas and indexes designed for multi-tenant performance and integrity?
All 8 models (`User`, `Project`, `CloudResource`, `Expense`, `Budget`, `Alert`, `ActivityLog`, `ImportBatch`) enable `strict: true`, `versionKey: false`, and `timestamps: true`. Tenant-owned collections prefix compound indexes with `ownerId` (e.g., `{ ownerId: 1, billingMonth: 1, incurredAt: -1 }` on `Expense`), and use **partial unique indexes**:
- `{ ownerId: 1, externalResourceId: 1 }` partial on `{ externalResourceId: { $type: 'string' } }` so multiple resources with `null` external IDs don't collide.
- `{ ownerId: 1, projectId: 1, provider: 1, month: 1 }` partial on `{ active: true }` so archived budgets don't block creating a new active budget for the same scope/month.
- `{ expiresAt: 1 }` (`expireAfterSeconds: 0`) TTL index on `ImportBatch` for automatic MongoDB cleanup.

### 6. Why store the JWT in an `HttpOnly` cookie instead of `localStorage`, and how do you revoke sessions?
Storing HS256 JWTs in an `HttpOnly`, `SameSite=Lax` cookie (`cl_auth`) prevents client-side JavaScript (and any XSS payload) from reading the token via `document.cookie` or `localStorage`. For server-side revocation, `User` stores an integer `tokenVersion` (`min: 0`), embedded in the JWT payload (`{ sub, tokenVersion }`). `requireAuth` fetches the user and rejects mismatches with `401 SESSION_REVOKED`. Password rotation (`POST /auth/change-password` and `PATCH /auth/password`) atomically increments `tokenVersion`, immediately invalidating all older sessions.

### 7. How does your CSRF protection work alongside `SameSite=Lax` cookies?
`SameSite=Lax` blocks most cross-site POSTs, and we layer **double-submit CSRF** (`server/src/middleware/csrf.ts`): `issueCsrfCookie` sets a readable `cl_csrf` cookie (32 random bytes hex), and `apiFetch` sends it back in `X-CSRF-Token`. `verifyCsrf` rejects missing headers (`403 CSRF_TOKEN_MISSING`) and compares header vs cookie using constant-time `crypto.timingSafeEqual` (`403 CSRF_TOKEN_INVALID`). On pre-auth `POST /auth/register` and `POST /auth/login`, `verifyAuthOrigin` validates `Origin`/`Referer` against `env.ALLOWED_ORIGINS` (requiring the header in `NODE_ENV=production`).

### 8. How do you validate requests and sanitize against NoSQL injection and error leakage?
1. `sanitizeBody` (`server/src/middleware/sanitizeBody.ts`) runs globally after `express.json({ limit: '1mb' })`, recursively checking up to depth `32` and rejecting keys starting with `$`, containing `.`, or matching `__proto__`, `constructor`, `prototype` (`400 INVALID_BODY_KEY`).
2. Route middleware (`validateBody`, `validateQuery`, `validateParams`) parses inputs through strict **Zod 4** schemas (note: Express 5 `req.query`/`req.params` are getter-based, so validated outputs are stored on `res.locals.query` and `res.locals.params`).
3. `errorHandler` maps `AppError`, `ZodError`, Mongoose `CastError`/`ValidationError`, Mongo `11000` duplicate keys (`409`), `MulterError` (`413`/`400`), and JSON `SyntaxError` (`400`) to consistent envelopes, while masking raw unhandled error messages in production (`'Internal server error'`).

### 9. Why use integer paise + `BigInt` instead of JavaScript `number` floats for INR?
IEEE-754 floats cannot represent base-10 decimals like `0.1` or `19.99` exactly (`19.99 * 100 === 1998.9999999999998`), causing off-by-one-paisa drift when summing thousands of invoices or computing percentages. In `server/src/domain/money.ts` and `client/src/lib/money.ts`, `parseRupeesToMinor` validates `/^(?:0|[1-9]\d*)(?:\.\d{1,2})?$/`, splits whole/fractional parts as strings, and computes `BigInt(whole) * 100n + BigInt(paddedFrac)`. Division (`halfUpDivideBigInt`) uses symmetric half-up integer math (`(2n * absNum + den) / (2n * den)`), and `formatMinorToInr` formats via `Intl.NumberFormat('en-IN')`.

### 10. How do you guarantee `Asia/Kolkata` (`IST`) reporting boundaries regardless of server OS timezone?
Server processes in Docker/CI often run in `UTC` while developer laptops may run in `IST` or another timezone. `server/src/domain/dates.ts` avoids local-timezone `Date` getters entirely, instead shifting UTC timestamps by `IST_OFFSET_MS = 330 * 60 * 1000` and reading `getUTCFullYear()` / `getUTCMonth()` / `getUTCDate()`. For example, `2026-03-31T18:30:00.000Z` equals `2026-04-01T00:00:00.000+05:30` and maps deterministically to `billingMonth = "2026-04"`. MongoDB daily facets also pass `timezone: 'Asia/Kolkata'` to `$dateToString`.

### 11. Why keep Actual Expenditure (`Expense`) strictly separate from Estimated Monthly Resource Cost (`CloudResource`)?
An inventory resource's `estimatedMonthlyCostMinor` is a forward-looking capacity run-rate (e.g., an EC2 instance provisioned mid-month or an idle RDS instance), whereas `Expense` records actual billed/imported financial transactions. Mixing them would double-count spend, corrupt budget utilization percentages, and trigger false overrun alerts when engineers catalog infrastructure. `OverviewPage` and `GET /api/v1/dashboard/provider-breakdown` display both side-by-side without ever summing them together.

### 12. What was the overlapping budget aggregation bug, and how did you fix it?
In `server/src/services/dashboard.service.ts`, if a workspace had both a global budget (e.g., ₹1,00,000 for all projects) and a project-scoped budget (e.g., ₹40,000 for `Core Platform API`) in the same month, naively summing `monthlyLimitMinor` and `actualSpendMinor` across all matching budgets double-counted both the limits and the spend. We fixed this with `findExactScopeBudget` and `resolveScopedBudgetLimitMinor`: KPI totals (`budgets.totalLimitMinor`, `budgets.totalActualSpendMinor`, `overallUtilizationPct`) and `forecast.monthlyLimitMinor` match only the **exact** `{ projectId, provider }` scope filter, while `budgets.riskSummary` evaluates each scoped budget individually from a single grouped `Expense` aggregation (zero N+1 queries).

### 13. How does the deterministic month-end run-rate forecast work?
`calculateMonthEndForecast` (`server/src/domain/forecast.ts`) inspects the target `monthKey` relative to the current IST month:
- **Invalid inputs** → `basis: 'invalid'`, `projectedMonthEndMinor: null`.
- **Future month** (`monthKey > currentIstMonth`) → `basis: 'future_month'`, `projectedMonthEndMinor: null`.
- **Closed month** (`monthKey < currentIstMonth`) → `basis: 'closed_month'`, `projectedMonthEndMinor = mtdActualMinor`, `dailyAverageMinor = halfUpDivideBigInt(mtd, daysInMonth)`.
- **Active current month** (`basis: 'run_rate'`): `dailyAverageMinor = halfUp(mtdActualMinor / elapsedDays)` and `projectedMonthEndMinor = halfUp(mtdActualMinor * daysInMonth / elapsedDays)`, also computing `remainingBudgetMinor` and `forecastOverspendMinor` when a scoped budget limit exists.

### 14. How do the 4 optimization rules work, and why separate `governance` from `cost_savings`?
`generateOptimizationRecommendations` (`server/src/domain/optimization.ts`) evaluates non-terminated resources in a strict, mutually exclusive order (`seenResourceIds` ensures at most one rule per resource):
1. `IDLE_RESOURCE` (`high`, 100% upper-bound savings) when `status === 'idle'` and `monthlyCostMinor > 0`.
2. `EXPENSIVE_STOPPED` (`high`, 100% upper-bound savings) when `status === 'stopped'` and `monthlyCostMinor > 0` (e.g., attached EBS/IP costs).
3. `LOW_UTILIZATION` (`medium`, 50% half-up savings) when `status === 'running'`, `0 <= utilizationPct < threshold` (default `20%`), and `utilizationMeasuredAt` is within the last **14 days** (`FOURTEEN_DAYS_MS`).
4. `PROJECT_CONCENTRATION` (`low`, `category: 'governance'`, `potentialMonthlySavingsMinor: 0`) when `>= 2` active projects exist and one project accounts for `>= 50%` of monthly spend. Separating `governance` guarantees concentration warnings never artificially inflate `totalPotentialMonthlySavingsMinor`.

### 15. Walk through the two-stage CSV import pipeline and deduplication.
1. **Preview (`POST /api/v1/expenses/import/preview`)**: Multer memory storage caps files at `2 MiB` (`MAX_CSV_BYTES`) and `1` file. `parseExpenseCsv` strips UTF-8 BOM, enforces exact headers (`date,provider,project,category,description,amount,currency`), and caps at `5,000` rows. `previewExpenseCsvImport` resolves active project names case-insensitively, parses INR via `parseRupeesToMinor`, computes a SHA-256 `dedupHash` over `[ownerId, date, provider, projectId, category, description, amountMinor]`, flags duplicates against both existing DB expenses (`duplicateSource: 'db'`) and earlier rows in the same file (`'csv'`), and stages an `ImportBatch` with a 30-minute TTL.
2. **Commit (`POST /api/v1/expenses/import/commit`)**: Checks batch ownership, status (`409` if already committed/in-progress/failed), and expiry (`410 IMPORT_BATCH_EXPIRED`), re-validates active projects and DB duplicates at commit time, inserts in chunks of `250`, clears `stagedRows`, extends TTL to 24 hours, and recomputes affected budget alerts.

### 16. How does CSV commit stay safe on standalone MongoDB without replica-set transactions?
During startup (`connectDb`), `server/src/config/db.ts` runs `hello` / `ismaster` to detect `setName` or `msg === 'isdbgrid'` (`supportsTransactions()`).
- On a replica set / MongoDB Atlas, `commitExpenseCsvImport` wraps the batch claim, chunked inserts, and batch completion inside `session.withTransaction()`.
- On standalone `mongod` (common locally on Windows), it performs an atomic `ImportBatchModel.findOneAndUpdate({ _id, ownerId, status: 'pending', expiresAt: { $gt: now } }, { $set: { status: 'committing', ... } })` lease to block concurrent double-commits, runs chunked `insertMany`, and in the `catch` block executes a **compensating rollback** (`ExpenseModel.deleteMany({ ownerId, importBatchId: claimed._id })`) and marks the batch `failed` with `failureReason`.

### 17. How do you prevent CSV formula injection on template and export downloads?
`sanitizeCsvCell` (`server/src/domain/csv.ts`) inspects every exported cell and prefixes any string matching `/^[\s\u00a0]*[=+\-@\t\r\n]/` with a leading single quote (`'`) before applying RFC-4180 double-quote escaping. Export responses (`GET /api/v1/expenses/export` and `/import/template`) also set `Content-Type: text/csv; charset=utf-8`, `Content-Disposition: attachment`, and `X-Content-Type-Options: nosniff`.

### 18. Why do you block deletions with `409 Conflict` instead of cascading or nullifying references?
In a financial audit ledger, cascading deletes when removing a Project or CloudResource would silently erase historical monthly spend, causing past budget reports and MoM analytics to change retroactively. Instead:
- `deleteProject` returns `409 PROJECT_IN_USE` if any `CloudResource`, `Expense`, or `Budget` references it; users **archive** projects (`status: 'archived'`).
- `deleteResource` and `projectId` reassignment in `updateResource` return `409 RESOURCE_REFERENCED_BY_EXPENSES` if any `Expense` references `resourceId`; users mark resources **`terminated`**.
- `deleteBudget` returns `409 BUDGET_HAS_ALERTS` if alerts exist; users **deactivate/archive** budgets instead.

### 19. Explain the stateful budget alert lifecycle (`open`, `acknowledged`, `resolved`, reopen).
Alerts are uniquely indexed on `{ budgetId: 1, month: 1, threshold: 1 }` for thresholds `80` (`warning`), `90` (`high`), and `100` (`critical`). When expenses or budgets change, `recomputeBudgetAlerts`:
- If a threshold is crossed and no alert exists → creates `open` (`read: false`).
- If an alert is `resolved` and the threshold is crossed again → transitions back to `open`, resets `read: false`, clears `resolvedAt`/`resolvedReason`, and increments `reopenedCount`.
- If an alert is `acknowledged` and still crossed → **preserves `acknowledged` status** (updates `actualSpendLatestMinor` and message copy without re-paging the user).
- If a threshold is no longer crossed → resolves `open`/`acknowledged` alerts with `resolvedReason: 'spend_dropped'` or `'budget_increased'` (or `'budget_archived'` on deactivation). Alerts are never deleted.

### 20. How did you harden password hashing against truncation and timing attacks?
Passwords use `bcryptjs` with `BCRYPT_ROUNDS = 12`. Because bcrypt silently truncates inputs after 72 bytes, both `server/src/schemas/auth.schema.ts` (`Buffer.byteLength <= 72`) and `client/src/pages/RegisterPage.tsx` (`TextEncoder().encode().length <= 72`) reject passwords exceeding 72 UTF-8 bytes so multi-byte characters don't create false security. During login (`auth.service.ts`), if an email does not exist, `loginUser` still executes `bcrypt.compare(input.password, DUMMY_BCRYPT_HASH)` before throwing `401 INVALID_CREDENTIALS` to mitigate user-enumeration timing side channels.

### 21. How is multi-tenant isolation enforced and verified?
There is no shared global workspace: every model (`Project`, `CloudResource`, `Expense`, `Budget`, `Alert`, `ActivityLog`, `ImportBatch`) stores `ownerId` (`ObjectId` -> `User`), and every service method and Mongoose filter scopes queries/mutations by `{ ownerId: req.user!.id }` (never trusting an `ownerId` from `req.body` or `req.query`). Cross-tenant `GET`/`PATCH`/`DELETE` attempts return `404` rather than leaking existence, verified explicitly in `server/tests/integration/isolation.test.ts`.

### 22. How do you mitigate ReDoS and brute-force abuse?
Search queries (`search` on projects, resources, expenses) pass through `escapeRegex` (`server/src/utils/regex.ts`), escaping `[.*+?^${}()|[\]\\]` before constructing a `RegExp`, avoiding catastrophic backtracking. Rate limiting (`express-rate-limit`, skipped in `NODE_ENV=test`) enforces 15-minute windows: `globalLimiter` (`300` reqs on `/api`), `authLimiter` (`30` reqs on `/register`, `/login`, password change), `importLimiter` (`20` reqs on CSV preview/commit), and `demoResetLimiter` (`5` reqs on `/settings/demo-reset`).

### 23. How do logging and request correlation work in production?
`requestIdMiddleware` attaches a UUID to every request (`X-Request-Id` header and `res.locals.requestId`), which `sendError` embeds into error responses for log correlation. `pinoHttp` logs requests (ignoring `/api/v1/health` noise) using `logger` (`server/src/config/logger.ts`), which redacts `req.headers.authorization`, `req.headers.cookie`, `res.headers["set-cookie"]`, `*.password`, `*.passwordHash`, and `*.token` to `[REDACTED]`.

### 24. How is CloudLedger deployed in production to avoid cross-origin cookie issues?
When `NODE_ENV=production`, `server/src/app.ts` serves the compiled Vite bundle (`client/dist`) via `express.static` and falls back to `index.html` for client-side routes (`app.get('/{*splat}', ...)`), after mounting `/api/v1` (with `Cache-Control: no-store`) and the `/api` JSON 404 handler. Serving SPA and API on the same origin ensures `HttpOnly`, `SameSite=Lax`, `Secure` cookies work reliably without third-party cookie restrictions.

### 25. Describe your testing pyramid and how MongoDB integration tests run locally and in CI.
- **Unit (`server/tests/unit/`, 6 files, 29 tests):** Pure domain logic (`money`, `dates`, `budget`, `forecast`, `optimization`, `csv`).
- **Integration (`server/tests/integration/`, 7 files, 18 tests):** Full Express 5 + Supertest + Mongoose 9 HTTP lifecycle (`auth`, `core`, `csv-import`, `dashboard-optimization`, `expenses-alerts`, `projects-resources`, `isolation`). `server/tests/setup.ts` detects `MONGOMS_SYSTEM_BINARY` or local Windows MongoDB `8.2.6` (`mongod.exe`) with fallback to `TEST_MONGODB_URI` (used by GitHub Actions `mongo:8.0` service container) and syncs all 8 model indexes before running.
- **Client (`client/src/tests/`, 4 files, 15 tests):** Vitest + jsdom + React Testing Library (`money`, `LoginPage`, `OverviewPage`, `CsvImportPage`).
- **E2E (`client/e2e/smoke.spec.ts`):** Playwright Chromium smoke spec covering register → project → resource → expense → budget → analytics → reload → logout (configured; requires manual run against live dev/prod servers).

### 26. How does the deterministic demo seed work, and how is `demo-reset` protected in production?
`server/src/seed/demoSeed.ts` uses a seeded `mulberry32` PRNG (`DEFAULT_PRNG_SEED = 20260401`) to wipe and idempotently recreate 4 projects, 24 multi-cloud resources, multi-month expenses, budgets, and recomputed alerts relative to the current IST month. `POST /api/v1/settings/demo-reset` requires `confirm: "RESET_DEMO_DATA"`, enforces CSRF + `demoResetLimiter` (`5` / 15 min) + an in-memory per-owner concurrency lock (`activeDemoResets`), and in `NODE_ENV=production` forbids execution (`403 DEMO_RESET_FORBIDDEN`) unless the user matches `DEMO_USER_EMAIL` or `ALLOW_PROD_SEED=true`.

### 27. Where are the current performance/scaling bottlenecks if usage grows 100x?
1. **Alert recomputation:** `recomputeAlertsForScope` iterates active budgets for affected months and runs `aggregateBudgetActualSpend` per budget; for thousands of concurrent budgets, this can be batched into a single grouped `$match/$group` aggregation or offloaded to a background job queue.
2. **CSV staging size:** `ImportBatch` stores up to `5,000` staged rows inside a single MongoDB document (well below MongoDB's 16 MiB BSON limit, but large imports >5,000 rows would need streaming object storage + worker ingestion).
3. **In-memory rate limiters & `activeDemoResets`:** Currently process-local; scaling horizontally across multiple Node instances would require a shared Redis store for `express-rate-limit` and distributed locks.

### 28. How would you evolve CloudLedger V1 to ingest live AWS/Azure/GCP billing data and multi-currency FX?
1. **Live Cloud Connectors:** Add an asynchronous ingestion worker polling **AWS Cost and Usage Reports (CUR / Cost Explorer)**, **Azure Cost Management Exports**, and **GCP BigQuery Billing Export**, normalizing line items into the existing `Expense` schema with `source: 'aws_cur' | 'azure_export' | 'gcp_bq'` and deterministic provider invoice IDs in `dedupHash` for idempotent re-syncs.
2. **Multi-Currency FX:** Store original transaction `originalAmountMinor` + `originalCurrency` alongside normalized ledger `amountMinor` (`INR`), plus a dated `FxRateSnapshot` table keyed by IST billing date so historical reports remain immutable even as daily exchange rates change.
