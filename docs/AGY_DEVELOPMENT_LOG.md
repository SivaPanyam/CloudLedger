# AGY Development Log — CloudLedger

> **Mandatory Compliance Disclosure:** **Antigravity (AGY) is a separate AI engineering tool and does NOT satisfy the employer's mandatory Code0 VS Code extension (`frigga.code0`) requirement.** The Code0 / IDE integration step remains **pending** a manual human session inside VS Code using the Code0 extension, and is recorded honestly as `[PENDING HUMAN CODE0 SESSION]` in [`docs/AI_DEVELOPMENT_LOG.md`](./AI_DEVELOPMENT_LOG.md). No Code0 logs or screenshots have been fabricated.

This document records **5 genuine AGY-assisted engineering activities** executed during the build, audit, and verification of CloudLedger (`v1.0.0-rc.1`).

---

## Activity 1: Monorepo Scaffolding & Pure Domain Layer

- **Objective:** Establish an npm workspaces TypeScript monorepo (`client/`, `server/`, `scripts/`) and implement pure, deterministic FinOps domain modules decoupled from HTTP and MongoDB drivers.
- **AGY Assistance:** Scaffolded workspace configs (`package.json`, `tsconfig.base.json`, `eslint.config.mjs`, `.prettierrc`) and implemented pure TypeScript domain engines with accompanying Vitest unit tests.
- **Files Involved:**
  - `package.json`, `tsconfig.base.json`, `eslint.config.mjs`, `.prettierrc`, `.env.example`
  - `server/src/domain/money.ts`, `server/src/domain/dates.ts`, `server/src/domain/budget.ts`, `server/src/domain/forecast.ts`, `server/src/domain/optimization.ts`, `server/src/domain/csv.ts`
  - `server/tests/unit/money.test.ts`, `dates.test.ts`, `budget.test.ts`, `forecast.test.ts`, `optimization.test.ts`, `csv.test.ts`
- **Changes:**
  - Implemented minor-unit INR integer arithmetic in paise (`parseRupeesToMinor`, `addMinor`, `halfUpDivideBigInt`, `formatMinorToInr`) with `MAX_SINGLE_AMOUNT_MINOR = 100_000_000_000`.
  - Implemented `Asia/Kolkata` (`IST_OFFSET_MS = 330 * 60 * 1000`) calendar parsing (`parseIstDateToUtc`), month boundaries (`getIstMonthBoundsUtc`), and elapsed-day calculations.
  - Implemented budget threshold evaluation (`[80, 90, 100]`), linear run-rate forecasting (`calculateMonthEndForecast`), 4-rule optimization analysis (`IDLE_RESOURCE`, `EXPENSIVE_STOPPED`, `LOW_UTILIZATION`, `PROJECT_CONCENTRATION`), and RFC-4180 CSV parsing/formula neutralization (`sanitizeCsvCell`).
- **Verification Commands:**
  ```bash
  npm run typecheck
  npm run test:unit --workspace=server
  ```
- **Actual Results:**
  - `npm run typecheck`: exited `0`.
  - `npm run test:unit --workspace=server`: `6` unit test files, `29` tests passed (`budget` `4`, `money` `7`, `csv` `4`, `optimization` `3`, `dates` `6`, `forecast` `5`).
- **What the Developer Should Independently Review:**
  - Confirm `parseRupeesToMinor` regex (`STRICT_RUPEE_REGEX`) and `MAX_SINGLE_AMOUNT_MINOR` align with expected financial ceiling rules.
  - Verify `LOW_UTILIZATION` 14-day telemetry staleness window (`FOURTEEN_DAYS_MS`) and `PROJECT_CONCENTRATION` `>= 50%` threshold assumptions.
- **Remaining Limitations:**
  - Currency is locked to `'INR'` (no multi-currency FX).
  - Run-rate forecast is strictly linear MTD (`mtdActualMinor * daysInMonth / elapsedDays`) without seasonality modeling.

---

## Activity 2: Express 5 + Mongoose 9 + Zod 4 Backend CRUD, Auth, CSRF & Alert Lifecycle

- **Objective:** Build the `/api/v1` REST backend with hardened cookie authentication, CSRF protection, multi-tenant isolation, 8 Mongoose schemas/indexes, CSV staging/commit, and stateful budget alerting.
- **AGY Assistance:** Implemented Express 5 app wiring, security middleware, Mongoose models, Zod 4 request schemas, service workflows, REST routers, and deterministic PRNG demo seed.
- **Files Involved:**
  - `server/src/app.ts`, `server/src/index.ts`, `server/src/config/{db,env,logger}.ts`
  - `server/src/middleware/{auth,csrf,errorHandler,rateLimit,requestId,sanitizeBody,validate}.ts`
  - `server/src/models/{user,project,cloudResource,expense,budget,alert,activityLog,importBatch,constants,index}.ts`
  - `server/src/schemas/*.ts`, `server/src/services/*.ts`, `server/src/routes/*.ts`
  - `server/src/seed/demoSeed.ts`, `scripts/create-indexes.ts`
- **Changes:**
  - Implemented `bcryptjs` (12 rounds, 72-byte UTF-8 limit), HS256 `HttpOnly` JWT cookies (`cl_auth`), `tokenVersion` session revocation, and `cl_csrf` / `X-CSRF-Token` constant-time double-submit CSRF (`verifyCsrf` / `verifyAuthOrigin`).
  - Built 8 Mongoose 9 models (`strict: true`, partial unique indexes on `externalResourceId` and active scoped `Budget`, TTL index on `ImportBatch.expiresAt`).
  - Implemented strict accounting separation (`Expense` vs `CloudResource`), deletion blocking (`409 PROJECT_IN_USE`, `409 RESOURCE_REFERENCED_BY_EXPENSES`, `409 BUDGET_HAS_ALERTS`), and stateful alert lifecycle (`open`, `acknowledged`, `resolved`, `reopenedCount`).
  - Built two-stage CSV import (`preview` with SHA-256 `dedupHash` + `commit` with replica-set transactions or atomic lease + compensating `deleteMany` rollback).
- **Verification Commands:**
  ```bash
  npm run lint
  npm run test:integration --workspace=server
  ```
- **Actual Results:**
  - `npm run lint`: exited `0`.
  - `npm run test:integration --workspace=server`: `7` integration test files, `18` tests passed (`auth` `5`, `core` `3`, `csv-import` `3`, `dashboard-optimization` `2`, `expenses-alerts` `2`, `projects-resources` `2`, `isolation` `1`).
- **What the Developer Should Independently Review:**
  - Review `ALLOWED_ORIGINS` and `TRUST_PROXY` production environment settings in `server/src/config/env.ts` and `server/src/middleware/csrf.ts`.
  - Review `settings.routes.ts` production `DEMO_USER_EMAIL` / `ALLOW_PROD_SEED` guard.
- **Remaining Limitations:**
  - Non-transactional standalone `mongod` CSV commits rely on atomic `ImportBatch` state claiming + compensating `deleteMany` rather than snapshot isolation.

---

## Activity 3: React 19 + Tailwind v4 + Recharts FinOps Frontend & Vitest/RTL Suite

- **Objective:** Build an accessible, responsive FinOps SPA covering authentication, overview KPIs, projects, cloud resources, expenses, CSV import, budgets/alerts, analytics, optimization, activity logs, and settings.
- **AGY Assistance:** Implemented React 19 SPA architecture, CSRF-aware API client, TanStack Query v5 hooks/query keys, Recharts visualizations, Tailwind v4 light/dark theming, and Vitest/React Testing Library suites.
- **Files Involved:**
  - `client/src/App.tsx`, `client/src/main.tsx`, `client/src/index.css`
  - `client/src/lib/{api,dates,money,queryKeys,types}.ts`
  - `client/src/hooks/{useAuth,useDebouncedValue,useTheme}.tsx`
  - `client/src/components/layout/*`, `client/src/components/charts/*`, `client/src/components/ui/*`
  - `client/src/pages/*.tsx` (`OverviewPage`, `ProjectsPage`, `ResourcesPage`, `ResourceDetailPage`, `ResourceFormPage`, `ExpensesPage`, `ExpenseFormPage`, `CsvImportPage`, `BudgetsPage`, `BudgetFormPage`, `AnalyticsPage`, `OptimizationPage`, `ActivityPage`, `SettingsPage`, `LoginPage`, `RegisterPage`, `NotFoundPage`)
  - `client/src/tests/{money.test.ts,LoginPage.test.tsx,OverviewPage.test.tsx,CsvImportPage.test.tsx,setup.ts,testUtils.tsx}`
- **Changes:**
  - Built `apiFetch` in `client/src/lib/api.ts` with `credentials: 'include'`, automatic `cl_csrf` header injection, and automatic `/auth/csrf` retry on `CSRF_TOKEN_MISSING` / `CSRF_TOKEN_INVALID`.
  - Built Recharts components (`SpendTrendChart`, `BudgetComparisonChart`, `ProviderBreakdownChart`, `CategoryBreakdownChart`, `ProjectCostChart`) with compact Indian currency formatting (`formatCompactInr`).
  - Added client-side 72-byte password check in `RegisterPage.tsx` and strict INR rupee parsing in `client/src/lib/money.ts`.
- **Verification Commands:**
  ```bash
  npm run test --workspace=client
  npm run build
  ```
- **Actual Results:**
  - `npm run test --workspace=client`: `4` test files, `15` tests passed (`money.test.ts` `6`, `LoginPage.test.tsx` `4`, `OverviewPage.test.tsx` `3`, `CsvImportPage.test.tsx` `2`).
  - `npm run build`: exited `0`, producing `client/dist` and `server/dist`.
- **What the Developer Should Independently Review:**
  - Visually inspect dark/light mode contrast, responsive table scrolling, and mobile sidebar behavior across all pages in a real browser.
- **Remaining Limitations:**
  - Automated client tests use mocked API responses (`vi.spyOn` / mock handlers) rather than a live browser; visual verification requires manual screenshot capture.

---

## Activity 4: Independent Phase 4/5 Engineering & Security Audit (`H1`–`H4`, `M1`–`M15`, `L1`–`L10`) and Targeted Fixes

- **Objective:** Conduct an adversarial code, architecture, and security audit across the codebase (categorized by severity: High `H1`–`H4`, Medium `M1`–`M15`, Low `L1`–`L10`), apply targeted fixes without architectural regressions, and verify with regression tests.
- **AGY Assistance:** Performed systematic static and runtime trace analysis across domain logic, MongoDB aggregations, middleware ordering, auth/CSRF flows, CSV import concurrency, and client validation, then implemented fixes and regression tests.
- **Files Involved:**
  - `server/src/services/dashboard.service.ts` (exact-scope budget matching `findExactScopeBudget` / `resolveScopedBudgetLimitMinor` to prevent overlapping global + project + provider budget double-counting)
  - `server/src/routes/auth.routes.ts` (`PATCH /api/v1/auth/password` parity alias alongside `POST /api/v1/auth/change-password`)
  - `server/src/schemas/auth.schema.ts` & `client/src/pages/RegisterPage.tsx` (`72`-byte UTF-8 bcrypt guard)
  - `server/src/middleware/sanitizeBody.ts` (`$`, `.`, `__proto__`, `constructor`, `prototype`, max depth `32`)
  - `server/src/services/import.service.ts` (atomic `pending -> committing` lease, commit-time re-check for archived projects & DB duplicates, standalone compensating `deleteMany`)
  - `server/src/services/alert.service.ts` (idempotent duplicate-key race handling, preserving `acknowledged` status, reopen counter on `resolved -> open`)
  - `server/src/domain/csv.ts` (`sanitizeCsvCell` formula neutralization with `X-Content-Type-Options: nosniff`)
  - `server/src/utils/regex.ts` (`escapeRegex` ReDoS guard) & `server/src/config/logger.ts` (Pino log redaction)
  - `server/tests/integration/*.test.ts` (regression coverage across auth parity, isolation, overlapping budgets, alert lifecycle, CSV rollback/dedup)
- **Changes:**
  - Eliminated overlapping budget limit/spend inflation in `dashboard.service.ts` so `totalLimitMinor` and `overallUtilizationPct` reflect only the exact matching scope (`findExactScopeBudget`), while `riskSummary` evaluates all scoped budgets without N+1 queries.
  - Hardened CSV commit against concurrent double-commits, expired 30-min batches (`410 IMPORT_BATCH_EXPIRED`), mid-flight project archival (`409 PROJECT_ARCHIVED`), and standalone MongoDB partial failures.
  - Added `PATCH /api/v1/auth/password` parity route, enforced `Buffer.byteLength <= 72`, and verified `tokenVersion` revocation across sessions.
- **Verification Commands:**
  ```bash
  npm run lint
  npm run typecheck
  npm run test --workspace=server
  npm run test --workspace=client
  npm run build
  ```
- **Actual Results:**
  - `npm run lint`: exited `0`.
  - `npm run typecheck`: exited `0`.
  - `npm run test --workspace=server`: `13` files, `47` tests passed.
  - `npm run test --workspace=client`: `4` files, `15` tests passed.
  - `npm run build`: exited `0`.
- **What the Developer Should Independently Review:**
  - Review `server/src/services/dashboard.service.ts` (`findExactScopeBudget`) to confirm UX expectations when viewing an unfiltered overview that has both a global budget and project-specific budgets.
  - Audit `server/src/middleware/csrf.ts` and `server/src/app.ts` CORS/cookie flags before deploying behind a TLS load balancer.
- **Remaining Limitations:**
  - Local `npm run build` and test suites verify compilation and integration logic, whereas remote GitHub Actions CI (`.github/workflows/ci.yml`) requires pushing to GitHub to observe a live runner execution.

---

## Activity 5: Live MongoDB `8.2.6` Verification, Playwright E2E Spec & Screenshot Automation

- **Objective:** Verify the test harness against a real local MongoDB `8.2.6` instance on Windows, configure end-to-end browser smoke testing with Playwright, and automate real browser screenshot capture and responsive overflow checks across key routes.
- **AGY Assistance:** Built the Windows MongoDB `8.2.6` binary detection and fallback test harness, updated the Playwright E2E smoke suite and config, created `scripts/capture-screenshots.mjs` to capture real Chromium screenshots across desktop (`1440x900`), dark mode, and mobile (`390x844`) viewports, and created `scripts/dev.ps1`.
- **Files Involved:**
  - `server/tests/setup.ts`, `server/tests/helpers.ts`
  - `client/playwright.config.ts`, `client/e2e/smoke.spec.ts`
  - `scripts/dev.ps1`, `scripts/capture-screenshots.mjs`, `.github/workflows/ci.yml`
  - `screenshots/01-dashboard.png` through `screenshots/12-csv-import.png`
- **Changes:**
  - Configured `server/tests/setup.ts` to resolve `MONGOMS_SYSTEM_BINARY` or `C:\Program Files\MongoDB\Server\8.2\bin\mongod.exe` (with `TEST_MONGODB_URI` / `mongodb://127.0.0.1:27017` fallback) and run `syncIndexes()` across all 8 models before executing integration tests.
  - Authored `client/e2e/smoke.spec.ts` covering: registration → project creation → resource creation → manual expense → budget creation → analytics view → reload persistence → logout.
  - Authored `scripts/capture-screenshots.mjs` using Playwright Chromium against `http://localhost:5000` (with console/page/HTTP error listeners and horizontal overflow checks at `1440x900`, `1280x800`, `768x1024`, and `390x844`) to generate 12 real application screenshots (`01-dashboard.png`–`12-csv-import.png`).
- **Verification Commands:**
  ```bash
  npm run test --workspace=server
  npm run seed
  node scripts/capture-screenshots.mjs
  ```
- **Actual Results:**
  - `npm run test --workspace=server`: passed (`13` files, `47` tests) against local MongoDB `8.2.6` (`SystemBinary`).
  - `screenshots/`: `12` PNG screenshots (`01-dashboard.png` through `12-csv-import.png`) generated on disk via `scripts/capture-screenshots.mjs`.
  - `client/playwright.config.ts` and `client/e2e/smoke.spec.ts`: configured; full `npm run test:e2e --workspace=client` execution against live dev/prod servers should be verified interactively by the developer.
- **What the Developer Should Independently Review:**
  - Run `npm run dev` + `npm run test:e2e --workspace=client` locally to observe the full Playwright smoke flow pass end-to-end.
  - Visually review the 12 generated PNGs in `screenshots/` (`01-dashboard.png`–`12-csv-import.png`) before final submission.
- **Remaining Limitations:**
  - **Code0 Blocker (Pending):** Complete the 5 interactive Code0 VS Code extension sessions (`frigga.code0`) and replace `[PENDING HUMAN CODE0 SESSION]` placeholders in `docs/AI_DEVELOPMENT_LOG.md`.
  - **Optional Live Hosting & Remote CI:** Remote GitHub Actions CI (`.github/workflows/ci.yml`) and optional cloud deployment require pushing to GitHub / configuring production hosting.
