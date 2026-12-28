# CloudLedger Release Notes — `v1.0.0-rc.1`

**Release Tag:** `v1.0.0-rc.1` (Release Candidate)  
**Repository:** `https://github.com/SivaPanyam/CloudLedger.git`

---

## Why `v1.0.0-rc.1` (Release Candidate) Instead of Final `v1.0.0`

All core application features, domain engines, security controls, automated unit/integration/component tests, and production builds are implemented and verified locally. This build is tagged **`v1.0.0-rc.1`** rather than final `v1.0.0` because the following **mandatory human-only steps** remain pending outside the codebase:

1. **Mandatory Code0 VS Code Extension Sessions (`frigga.code0`):** The 5 Code0 evidence blocks in [`docs/AI_DEVELOPMENT_LOG.md`](./AI_DEVELOPMENT_LOG.md) are marked `[PENDING HUMAN CODE0 SESSION]` until completed manually by the developer in VS Code. (AGY engineering logs in [`docs/AGY_DEVELOPMENT_LOG.md`](./AGY_DEVELOPMENT_LOG.md) are separate and do not substitute for Code0.)
2. **Playwright E2E Verification:** `client/e2e/smoke.spec.ts` is configured; an automated screenshot suite (`scripts/capture-screenshots.mjs`) captured 12 real Chromium views (`screenshots/01-dashboard.png`–`12-csv-import.png`), while interactive E2E sign-off (`npm run test:e2e --workspace=client`) against live servers remains recommended for final release sign-off.
3. **Optional Cloud Deployment & Remote CI Run:** GitHub Actions CI (`.github/workflows/ci.yml`) is authored for Node `24.x` + MongoDB `8.0`; optional live cloud hosting and remote CI run are pending push/deployment.

---

## Implemented Features

### 1. FinOps Domain & Accounting Architecture (`server/src/domain/`)
- **Minor-Unit INR Arithmetic (`money.ts`):** Stores and computes all currency values in integer paise (`1 INR = 100 paise`, `MAX_SINGLE_AMOUNT_MINOR = 100_000_000_000`) using `BigInt` decimal parsing (`parseRupeesToMinor`) and symmetric half-up division (`halfUpDivideBigInt`).
- **IST Reporting Boundaries (`dates.ts`):** Normalizes calendar dates (`YYYY-MM-DD`) and billing months (`YYYY-MM`) to `Asia/Kolkata` (`UTC+05:30`) independent of server OS timezone.
- **Strict Actual vs Estimated Separation:** Actual expenses (`Expense`) and provisioned resource run-rates (`CloudResource`) are persisted, aggregated, and displayed side-by-side without ever mixing into budget utilization or alerts.
- **Deterministic Run-Rate Forecast (`forecast.ts`):** Computes IST MTD linear projections (`run_rate`, `closed_month`, `future_month`, `invalid`) with remaining budget and projected overspend metrics.
- **4-Rule Optimization Engine (`optimization.ts`):** Evaluates `IDLE_RESOURCE`, `EXPENSIVE_STOPPED`, `LOW_UTILIZATION` (`< threshold`, 14-day freshness check), and `PROJECT_CONCENTRATION` (`>= 50%` single-project share, separated as `governance` with `0` savings).

### 2. Backend REST API (`/api/v1`, Express 5 + Mongoose 9 + Zod 4)
- **Authentication & Sessions:** Registration, login, logout, profile update (`name`, `timezone`), and password rotation (`POST /api/v1/auth/change-password` and `PATCH /api/v1/auth/password`).
- **Projects & Cloud Resources:** Full CRUD, archive/restore lifecycle for projects, resource telemetry/status tracking (`running`, `idle`, `stopped`, `terminated`), and strict `409 Conflict` referential deletion guards (`PROJECT_IN_USE`, `RESOURCE_REFERENCED_BY_EXPENSES`).
- **Expenses & CSV Pipeline:** Manual CRUD, monthly summary aggregations, two-stage CSV import (`template`, `preview` with SHA-256 `dedupHash` & 30-min `ImportBatch` TTL, `commit` with transaction or standalone compensating rollback), and formula-safe RFC-4180 CSV export.
- **Budgets, Alerts & Activity:** Monthly scoped budgets (`80%`, `90%`, `100%`), stateful alerts (`open`, `acknowledged`, `resolved`, `reopenedCount`), and immutable `ActivityLog` audit history.
- **Dashboard, Analytics, Optimization & Seed:** Multi-month trends, provider matrix, daily/monthly analytics, optimization recommendations, `npm run seed`, and guarded `POST /api/v1/settings/demo-reset`.
- **OpenAPI Specification:** Complete OpenAPI 3.1.0 contract in [`docs/openapi.yaml`](./openapi.yaml).

### 3. Frontend SPA (`client/`, React 19 + Vite 6 + Tailwind CSS v4)
- Responsive FinOps UI across Overview, Projects, Cloud Resources, Expenses, CSV Import, Budgets & Alerts, Analytics & Forecast, Optimization, Activity Log, and Settings.
- Light/dark mode toggle (`ThemeProvider`), accessible loading/empty/error states, Recharts visualizations with Indian currency formatting, and automatic CSRF header injection/retry in `client/src/lib/api.ts`.

---

## Phase 4/5 Engineering & Security Audit Fixes Included

- **Overlapping Budget Aggregation Fix (`dashboard.service.ts`):** Replaced naive budget summation with exact-scope matching (`findExactScopeBudget`, `resolveScopedBudgetLimitMinor`) so overlapping global + project + provider budgets never double-count limits or actual spend.
- **Auth Parity & Bcrypt 72-Byte Guard (`auth.routes.ts`, `auth.schema.ts`, `RegisterPage.tsx`):** Wired `PATCH /api/v1/auth/password` to the identical middleware/handler as `POST /api/v1/auth/change-password`; enforced UTF-8 `<= 72` byte limit on both client and server; added timing-comparable dummy bcrypt comparison on unknown email login.
- **Session & CSRF Hardening (`auth.ts`, `csrf.ts`):** Enforced `HS256` algorithm pinning, `HttpOnly` + `SameSite=Lax` cookies (`Secure` in production), `tokenVersion` revocation, constant-time `crypto.timingSafeEqual` CSRF comparison, and `verifyAuthOrigin` on login/register.
- **Injection, ReDoS & CSV Safety (`sanitizeBody.ts`, `regex.ts`, `csv.ts`, `logger.ts`):** Blocked `$`/`.`/`__proto__`/`constructor`/`prototype` keys up to depth `32`, escaped regex metacharacters in search filters, neutralized spreadsheet formula prefixes (`=`, `+`, `-`, `@`, `\t`, `\r`, `\n`), set `X-Content-Type-Options: nosniff`, and redacted sensitive headers/fields in Pino logs.
- **Standalone MongoDB CSV Commit Safety (`import.service.ts`):** Added atomic `pending -> committing` lease claiming, commit-time active project & duplicate re-validation, and compensating `ExpenseModel.deleteMany` rollback when running without replica-set transactions.
- **Alert Lifecycle Race & State Preservation (`alert.service.ts`):** Handled concurrent duplicate-key creation idempotently, preserved `acknowledged` status while still crossed, and incremented `reopenedCount` when resolved alerts re-cross thresholds.

---

## Verification Status (Local)

- `npm run lint` → Passed (exit `0`)
- `npm run typecheck` → Passed (exit `0`)
- `npm run test --workspace=server` → Passed (`13` files, `47` tests against MongoDB `8.2.6`)
- `npm run test --workspace=client` → Passed (`4` files, `15` tests)
- `npm run build` → Passed (exit `0`, client + server bundles)
- `npm run test:e2e --workspace=client` → Configured (`client/e2e/smoke.spec.ts`), pending live execution against running servers

---

## Known Limitations (V1 Scope)

- **Manual / CSV Ingestion Only:** No live polling of AWS Cost Explorer, Azure Cost Management, or GCP Cloud Billing APIs in V1.
- **INR-Only Currency:** All ledgers and resources operate exclusively in INR minor units (`paise`).
- **Linear MTD Run-Rate Forecasting:** Projections do not model day-of-week seasonality or usage spikes.
- **Standalone MongoDB Commit Semantics:** Without a replica set (e.g., MongoDB Atlas), CSV commits use atomic batch claiming + compensating cleanup rather than multi-document snapshot isolation.
