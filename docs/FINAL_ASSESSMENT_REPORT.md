# CloudLedger — Final Engineering & Assessment Report

**Project:** CloudLedger (`v1.0.0-rc.1`)  
**Repository:** `https://github.com/SivaPanyam/CloudLedger.git`  
**Stack:** MongoDB `8.2.6`, Express `5`, React `19`, Node.js (`>=22.12`, `24.x` CI), TypeScript `5.x` (npm workspaces monorepo)

---

## 1. Implementation Summary

CloudLedger is a full-stack multi-cloud FinOps governance and cost-ledger platform designed around three strict financial and architectural invariants:

1. **Strict Accounting Separation:** Actual billed/imported expenses (`Expense` collection) and provisioned infrastructure capacity estimates (`CloudResource.estimatedMonthlyCostMinor`) are stored, aggregated, and rendered side-by-side without ever mixing into budget utilization or alert triggers.
2. **Minor-Unit INR Integer Arithmetic:** Every currency amount is stored in integer paise (`1 INR = 100 paise`, capped at `MAX_SINGLE_AMOUNT_MINOR = 100_000_000_000`) and parsed/divided with `BigInt` (`parseRupeesToMinor`, `halfUpDivideBigInt` in `server/src/domain/money.ts` and `client/src/lib/money.ts`) to prevent IEEE-754 floating-point drift.
3. **Deterministic `Asia/Kolkata` (`IST`, `+05:30`) Boundaries:** All calendar dates (`YYYY-MM-DD`) and billing months (`YYYY-MM`) are derived via `IST_OFFSET_MS = 330 * 60 * 1000` (`server/src/domain/dates.ts`), ensuring identical month cutoffs regardless of host OS timezone.

### Delivered Capabilities
- **Backend (`/api/v1`, Express 5 + Mongoose 9 + Zod 4):** Authentication (`bcryptjs` 12 rounds + 72-byte UTF-8 guard, `HttpOnly` HS256 JWT cookies, `tokenVersion` revocation, password-rotation parity routes), projects lifecycle, multi-cloud resource inventory (`aws`, `azure`, `gcp`, `other`), manual expense ledger, two-stage CSV import (`template`, `preview` with SHA-256 `dedupHash` and 30-minute `ImportBatch` TTL, `commit` with replica-set transactions or atomic lease + compensating rollback), formula-safe RFC-4180 CSV export, scoped monthly budgets (`80%`, `90%`, `100%`), stateful alerts (`open`, `acknowledged`, `resolved`, `reopenedCount`), deterministic MTD linear run-rate forecasting, 4-rule optimization engine (`IDLE_RESOURCE`, `EXPENSIVE_STOPPED`, `LOW_UTILIZATION`, `PROJECT_CONCENTRATION` separated as `governance`), immutable `ActivityLog`, and idempotent demo seeding (`npm run seed` / `POST /api/v1/settings/demo-reset`).
- **Frontend (`client/`, React 19 + Vite 6 + Tailwind CSS v4 + TanStack Query 5 + Recharts 2):** Responsive light/dark UI across Overview, Projects, Cloud Resources (list, detail, form), Expenses (list, form, CSV import), Budgets & Alerts, Analytics & Forecast, Optimization, Activity Log, Settings, Login, and Register, backed by CSRF-aware `apiFetch` retry logic.

---

## 2. Engineering & Security Audit Summary

An adversarial engineering and security audit was completed and remediated directly in code with regression tests:

### High-Severity Fixes Applied
1. **Overlapping Budget Aggregation Fix (`server/src/services/dashboard.service.ts`):** Replaced naive summation across overlapping global, project, and provider budgets with exact-scope matching (`findExactScopeBudget` / `resolveScopedBudgetLimitMinor`), preventing double-counted limits and spend in overview KPIs and forecast caps (verified by `dashboard-optimization.test.ts`).
2. **Strict Double-Submit CSRF Without Origin Fallback (`server/src/middleware/csrf.ts`):** Removed `req.protocol/host` and Origin/Referer bypass fallbacks in `verifyCsrf` so every mutating authenticated request must supply a `X-CSRF-Token` header matching the `cl_csrf` cookie via constant-time `crypto.timingSafeEqual`; `isOriginAllowed` strictly enforces `env.ALLOWED_ORIGINS`.
3. **Production Same-Origin Static Asset Path (`server/src/app.ts`):** Fixed `clientDistPath` from `../../../client/dist` to `../../client/dist` (relative to `server/dist/app.js`), enabling Express 5 to serve `client/dist` cleanly in `NODE_ENV=production`.
4. **Strict CSP `script-src 'self'` Compliance (`client/index.html`, `client/public/theme-init.js`):** Extracted the inline theme bootstrap script into `client/public/theme-init.js` (`<script src="/theme-init.js"></script>`) so Helmet's strict `Content-Security-Policy` (`script-src 'self'`) passes with zero inline script violations.

### Key Medium-Severity & Concurrency Fixes Applied
- **CSV Import Commit Concurrency & Re-Validation (`server/src/services/import.service.ts`):** Added atomic `pending -> committing` lease (`COMMIT_LEASE_MS`), commit-time re-checks for archived projects (`409 PROJECT_ARCHIVED`) and database duplicates, `stagedRows` cleanup after commit, and standalone MongoDB compensating `ExpenseModel.deleteMany` rollback.
- **Forecast Safe-Integer Guard (`server/src/domain/forecast.ts`):** Added `Number.MAX_SAFE_INTEGER` bounds checking on `BigInt` daily-average and projected month-end calculations, returning `basis: 'invalid'` cleanly on overflow.
- **Alert Reopen Atomicity & Active Budget Check (`server/src/services/alert.service.ts`):** Converted `resolved -> open` alert reopening to atomic `findOneAndUpdate` (`$inc: { reopenedCount: 1 }`), added `BudgetModel.exists` guards before creating/reopening alerts, supported `activeOnly` filtering, and restricted `optimization.service.ts` concentration aggregation to active project IDs.
- **Body Sanitization Depth & Prototype Guard (`server/src/middleware/sanitizeBody.ts`):** Blocked `prototype` alongside `__proto__`, `constructor`, `$` prefixes, and `.` keys, and enforced `MAX_BODY_DEPTH = 32` (`400 PAYLOAD_TOO_DEEP`).
- **Rate Limiting, Production Secret Guard, Cache & Log Redaction (`server/src/middleware/rateLimit.ts`, `auth.routes.ts`, `settings.routes.ts`, `app.ts`, `env.ts`, `logger.ts`, `csv.ts`, `schemas/`):** Added `demoResetLimiter` (`5`/15m) + in-process `activeDemoResets` lock, applied `authLimiter` (`30`/15m) to password-change routes, set `Cache-Control: no-store` on `/api/v1`, rejected placeholder `JWT_SECRET` in production, redacted `x-csrf-token` / `currentPassword` / `newPassword` / `csrfToken` in Pino logs, tightened CSV formula prefix regex (`/^[\s\u00a0]*[=+\-@\t\r\n]/`), aligned `.env.example` demo credentials with `demoSeed.ts`, and rejected unsupported currencies (`USD`) and invalid `incurredAt` timestamps in Zod schemas.

### Remaining Dependency Note (`npm audit`)
- **`csv-parse < 7.0.2` (prototype-pollution advisory in `server` dependency `"csv-parse": "^6"`):** Flagged as a dev/prod advisory note when upgrading dependencies is evaluated. **Not currently exploitable** in CloudLedger because `server/src/domain/csv.ts` invokes `csv-parse/sync` strictly with `columns: false` (returns positional `string[][]` arrays, never object dictionaries) and does not enable `group_columns_by_name`.
- Note: Running `npm audit --json` in this sandboxed environment returned `403 Forbidden` from the npm advisory bulk endpoint, so live online audit re-polling should be run in an unrestricted network environment or CI before release.

---

## 3. Testing & Verification Results

All automated checks below were executed after the application code and security audit changes against Node.js and local MongoDB `8.2.6` (`SystemBinary`):

| Check | Command | Scope & Result | Status |
|---|---|---|---|
| **Lint** | `npm run lint` | ESLint 9 across `server/src`, `server/tests`, `client/src` | **Passed** (`exit 0`) |
| **Typecheck** | `npm run typecheck` | `tsc --noEmit` across `server` and `client` | **Passed** (`exit 0`) |
| **Server Tests** | `npm run test --workspace=server` | **49 tests passed** across **13 files** (`29` unit tests across `6` files + `20` integration tests across `7` files against MongoDB `8.2.6`) | **Passed** (`exit 0`) |
| **Client Tests** | `npm run test --workspace=client` | **15 tests passed** across **4 files** (`money.test.ts` `6`, `LoginPage.test.tsx` `4`, `OverviewPage.test.tsx` `3`, `CsvImportPage.test.tsx` `2`) | **Passed** (`exit 0`) |
| **Production Build** | `npm run build` | Vite `6` client bundle (`client/dist`) + `tsc` server bundle (`server/dist`) | **Passed** (`exit 0`) |
| **Live Playwright E2E** | `npm run test:e2e --workspace=client` | **1 live Playwright E2E smoke test** (`client/e2e/smoke.spec.ts` in Chromium against production same-origin Express 5 + MongoDB `8.2.6`: register → project → resource → expense → budget → analytics → reload persistence → logout) | **Passed** |
| **Browser & Viewport Audit** | `node scripts/capture-screenshots.mjs` | **12 PNG captures** against `http://localhost:5000` (`NODE_ENV=production`): **0 console errors**, **0 page errors**, **0 failed HTTP requests**, **0 horizontal overflow issues** across `1440×900`, `1280×800`, `768×1024`, `390×844` | **Passed** |

---

## 4. Security Verification Matrix

| Control | Implementation Details | Verification |
|---|---|---|
| **Password Storage & Timing** | `bcryptjs` (12 rounds), UTF-8 `<= 72` byte guard (client + server), dummy hash compare on unknown email | `auth.test.ts` |
| **Session Cookies & Revocation** | `HttpOnly`, `SameSite=Lax`, `Secure` (prod) `cl_auth` cookie; pinned `HS256`; `User.tokenVersion` incremented on password change | `auth.test.ts`, `core.test.ts` |
| **Double-Submit CSRF & Origin** | `cl_csrf` + `X-CSRF-Token` verified via `crypto.timingSafeEqual` (no Origin fallback on `verifyCsrf`); `verifyAuthOrigin` restricts pre-auth routes to `ALLOWED_ORIGINS` | `auth.test.ts`, `core.test.ts` |
| **CSP & HTTP Headers** | `helmet()` with strict `script-src 'self'` (external `/theme-init.js`), `x-powered-by` disabled, `Cache-Control: no-store` on `/api/v1`, `X-Content-Type-Options: nosniff` on CSV exports | Browser audit (`0` console/CSP errors), `core.test.ts` |
| **Input & Injection Defense** | `sanitizeBody` (`$`, `.`, `__proto__`, `constructor`, `prototype`, max depth `32`), Zod 4 schemas, Mongoose `strict: true`, `escapeRegex`, CSV formula neutralization (`sanitizeCsvCell`) | `core.test.ts`, `csv.test.ts`, `expenses-alerts.test.ts` |
| **Rate Limiting & DoS Caps** | `globalLimiter` (`300`/15m), `authLimiter` (`30`/15m), `importLimiter` (`20`/15m), `demoResetLimiter` (`5`/15m), `1mb` JSON limit, `2 MiB` / `5,000` row CSV limits | `rateLimit.ts`, `csv.test.ts` |
| **Logging & Tenant Isolation** | Pino redaction (`authorization`, `cookie`, `x-csrf-token`, `set-cookie`, `password`, `passwordHash`, `currentPassword`, `newPassword`, `token`, `csrfToken`); all queries scoped by `ownerId` | `logger.ts`, `isolation.test.ts` |

---

## 5. User Experience & Responsive Verification

- **Routes Verified in Chromium:** `/login`, `/`, `/resources`, `/resources/:id`, `/expenses`, `/expenses/import`, `/budgets`, `/analytics`, `/optimization`, `/activity` (light mode, dark mode, and mobile).
- **Viewports Tested:** `1440×900`, `1280×800`, `768×1024`, and `390×844` — **0 horizontal overflow issues**, **0 console errors**, **0 uncaught page errors**, **0 failed requests**.
- **3 UX Polish Fixes Applied:**
  1. **Active-Only Unread Alert Filtering (`Topbar.tsx`, `OverviewPage.tsx`):** Filtered topbar bell and overview unread alerts with `activeOnly: true` so resolved historical alerts do not persist as active alert badges, and updated the overview budget KPI card to display `X Scoped` cleanly when no exact-scope budget exists.
  2. **Mobile Topbar Overflow Fix (`Topbar.tsx`):** Applied `hidden sm:block` to the secondary search-target `<select>` so the header fits cleanly at `390×844`.
  3. **Resource Telemetry Timestamp Preservation (`ResourceFormPage.tsx`):** Preserved existing `utilizationMeasuredAt` on resource edits when `utilizationPercentage` is unchanged, preventing artificial freshness resets.

---

## 6. Documentation & Visual Artifacts

- **Screenshots (`screenshots/`):** `12` genuine PNG captures (`01-dashboard.png` through `12-csv-import.png`) indexed in [`screenshots/README.md`](../screenshots/README.md) and embedded in [`README.md`](../README.md).
- **OpenAPI Contract (`docs/openapi.yaml`):** OpenAPI `3.1.0` specification covering **`38` paths** and **`55` operations**.
- **Full Documentation Suite (`docs/`):**
  - `ARCHITECTURE.md`, `API.md`, `openapi.yaml`, `DATA_MODEL.md`, `SECURITY.md`, `TESTING.md`, `DECISIONS.md`, `LIMITATIONS.md`, `DEMO_GUIDE.md`, `INTERVIEW_PREPARATION.md`, `RELEASE_NOTES.md`, `AGY_DEVELOPMENT_LOG.md`, `AI_DEVELOPMENT_LOG.md`, `SUBMISSION_CHECKLIST.md`, `FINAL_ASSESSMENT_REPORT.md`.

---

## 7. Deployment Status

- **Verified Locally:** Production same-origin build (`npm run build` followed by `NODE_ENV=production` Express 5 server) serves `client/dist` via `../../client/dist` alongside `/api/v1` and MongoDB `8.2.6`, verified end-to-end by Playwright and `scripts/capture-screenshots.mjs`.
- **Pending:** Optional live cloud hosting deployment (e.g., Render/Railway/Fly + MongoDB Atlas) and recording a public production URL.

---

## 8. GitHub & CI Status

- **Remote Repository:** `https://github.com/SivaPanyam/CloudLedger.git`
- **CI Workflow Authored:** `.github/workflows/ci.yml` configured for Node `24.x` + MongoDB `8.0` service (`lint`, `typecheck`, `test:server`, `test:client`, `build`).
- **Remote CI Status:** Because the GitHub CLI (`gh`) is unavailable in the local Windows shell and final updates require pushing, remote GitHub Actions run status **requires manual verification in the GitHub Actions tab** after pushing.

---

## 9. AI Development Compliance

- **Antigravity (AGY) Usage:** Documented transparently across 5 engineering, audit, and verification activities in [`docs/AGY_DEVELOPMENT_LOG.md`](./AGY_DEVELOPMENT_LOG.md).
- **Mandatory Code0 VS Code Extension (`frigga.code0`):** Marked `[PENDING HUMAN CODE0 SESSION]` in [`docs/AI_DEVELOPMENT_LOG.md`](./AI_DEVELOPMENT_LOG.md). Code0 integration could not be completed automatically due to the CodeZero/Claude Code IDE integration blocker and requires a manual human developer session in VS Code before final employer submission. No Code0 logs or artifacts were fabricated.

---

## 10. Known Limitations (V1 Scope)

1. **Manual Inventory & CSV Input:** No live polling of AWS Cost Explorer, Azure Cost Management, or GCP Cloud Billing APIs.
2. **INR-Only Currency:** All schemas and calculations operate solely in INR minor units (paise).
3. **Linear Run-Rate Forecasting (Not ML):** `calculateMonthEndForecast` projects MTD actuals linearly without seasonality or ML modeling.
4. **Standalone MongoDB Rollback:** Without a replica set, CSV import commit uses atomic `ImportBatch` leasing + compensating `deleteMany` rather than multi-document snapshot transactions.
5. **Pending Human Steps:** Mandatory Code0 VS Code extension sessions (`docs/AI_DEVELOPMENT_LOG.md`), remote CI check after `git push`, and optional cloud deployment.

---

## 11. Frigga Cloud Labs Assessment Readiness Table

| Criterion | Weight | Concrete Evidence in Repository | Honest Gaps / Pending Actions |
|---|---|---|---|
| **Technical Implementation** | **25%** | Full-stack MERN + TypeScript strict monorepo; pure `domain/` FinOps engines (BigInt INR paise, IST boundaries, linear forecast, 4-rule optimization); 8 Mongoose 9 models with partial unique & TTL indexes; same-origin Express 5 production serving | Manual resource/expense entry only (no live AWS/Azure/GCP API sync); INR-only V1 scope |
| **Code Quality & Architecture** | **20%** | Layered `routes -> services -> domain/models`; Zod 4 validation; centralized `queryKeys` & CSRF-retrying `apiFetch`; ESLint 9 + `tsc --noEmit` passing (`exit 0`); Phase 4/5 audit fixes (`H1`–`H4`, `M1`–`M15`) | `npm audit` bulk check blocked in offline sandbox (`csv-parse < 7.0.2` noted, non-exploitable with `columns: false`) |
| **Problem-Solving & Rigor** | **15%** | Strict Actual vs Estimated accounting separation; overlapping budget exact-scope fix; standalone MongoDB compensating rollback; stateful alert lifecycle (`open`/`acknowledged`/`resolved`/reopen); `BigInt` safe-integer overflow guards | Linear MTD forecast rather than seasonal/ML modeling; standalone `mongod` lacks snapshot isolation |
| **AI Tool Usage** | **15%** | Genuine, verified AGY engineering log (`docs/AGY_DEVELOPMENT_LOG.md`) with exact commands and outputs; zero fabricated Code0 evidence | **Critical gap until completed:** Mandatory Code0 VS Code extension (`frigga.code0`) human sessions in `docs/AI_DEVELOPMENT_LOG.md` remain `[PENDING HUMAN CODE0 SESSION]` |
| **Functionality & Testing** | **10%** | **49 server tests** (`29` unit + `20` integration against MongoDB `8.2.6`), **15 client tests** (Vitest + RTL), **1 live Playwright E2E smoke test**, `0` console/page/HTTP/overflow errors across 4 viewports | Remote GitHub Actions CI run requires `git push` and manual check in the Actions tab |
| **GitHub & Documentation** | **10%** | `README.md` with 6 embedded real screenshots, `screenshots/README.md` (12 PNGs), `docs/openapi.yaml` (`38` paths / `55` ops), `ARCHITECTURE.md`, `API.md`, `DATA_MODEL.md`, `SECURITY.md`, `TESTING.md`, `DECISIONS.md`, `DEMO_GUIDE.md`, `INTERVIEW_PREPARATION.md`, `RELEASE_NOTES.md`, `FINAL_ASSESSMENT_REPORT.md` | Changes currently in local working tree pending commit/push to `https://github.com/SivaPanyam/CloudLedger.git` |
| **Independent Understanding** | **5%** | Structured architecture walkthrough and 28 grounded Q&A items in `docs/INTERVIEW_PREPARATION.md` + 2–3 min script in `docs/DEMO_GUIDE.md` | Requires developer personal review and live walkthrough readiness (plus Code0 IDE session) |


---

## Final Release Verification Addendum (`v1.0.0-rc.1`)

Executed after baseline commit `4c8caadac4d0fb5065e0455992ea72d6b440ecda`.

### 1. Git Repository Hygiene
- `git ls-files` confirmed **zero** tracked `.env`, `node_modules`, `bun.lock`, or secret files.
- **Uncommitted `package.json` version pins** (matching `package-lock.json` installed versions) and **untracked `bun.lock`** (generated outside npm at `15:32:28`, `150,996` bytes) were left untouched per user-change preservation policy. `npm` remains the sole documented and CI-enforced package manager.

### 2. Dependency Security (`GHSA-8cw4-87c7-c6xx`)
- Upgraded `csv-parse` in `server/package.json` from `6.2.1` to patched **`7.0.3`** (without running `npm audit fix --force`).
- `npm audit --omit=dev` now reports: **`found 0 vulnerabilities`**.
- Verified CSV regression suite with `csv-parse@7.0.3`: `typecheck --workspace=server` exit `0`, `tests/unit/csv.test.ts` (`4/4`), `tests/integration/csv-import.test.ts` (`3/3`), `tests/integration/expenses-alerts.test.ts` (`3/3`), `build --workspace=server` exit `0`.
- Remaining `8` findings from full `npm audit` are strictly in `devDependencies` (`vitest`, `tinypool`, `@vitest/mocker`, `mongodb-memory-server`, `jsdom`, `parse5`).

### 3. Fresh Clone Verification (Isolated Temp Directory)
- Cloned `https://github.com/SivaPanyam/CloudLedger.git` (`4c8caad`) into `%TEMP%\cloudledger-fresh-verify` using isolated DB `cloudledger_fresh_verify` (existing databases untouched; temp directory deleted afterward).
- Verified sequentially: `npm ci` (`571` packages) → `npm run typecheck` → `npm run lint` → `npm run build` → `npm run seed` (`4` projects, `24` resources, `102` expenses, `6` budgets, `8` alerts) → `npm run test --workspace=server` (**`13` files, `49/49` passed**) → `npm run test --workspace=client` (**`4` files, `15/15` passed**).
- Result: **`FRESH_CLONE_SUCCESS=TRUE`** (exit `0`).

### 4. Expanded Playwright E2E Coverage (Live `NODE_ENV=production` on `:5000`)
- Added `client/e2e/security-and-alerts.spec.ts` covering budget threshold alerts (`>=80%`/`90%` triggered by `₹9,500` expense against `₹10,000` budget, persisted across reload) and multi-tenant isolation (second user sees zero records in UI and receives `404` on direct `GET /api/v1/projects/:id`).
- Executed full Playwright suite: **`2 passed (11.0s)`**, exit `0`:
  - `e2e/security-and-alerts.spec.ts` (`5.9s`) — passed
  - `e2e/smoke.spec.ts` (`3.4s`) — passed
- Workflows not yet automated in Playwright E2E (covered by backend integration / RTL tests): CSV import UI commit flow, resource/project delete-protection 409 UI dialogs, settings password change & demo-reset dialog.

### 5. GitHub Actions CI Status (Confirmed via GitHub API)
- Run `52276241487` (`4c8caadac4d0fb5065e0455992ea72d6b440ecda`): **`completed / success`** — `https://github.com/SivaPanyam/CloudLedger/actions/runs/52276241487`
- Run `52260636547` (`62e67f33b1990186ee5e94c06fc2223f2903e157`): **`completed / success`** — `https://github.com/SivaPanyam/CloudLedger/actions/runs/52260636547`

### 6. Remaining Blockers
- **Mandatory Code0 VS Code extension (`frigga.code0`)**: Still `[PENDING HUMAN CODE0 SESSION]` in `docs/AI_DEVELOPMENT_LOG.md`. No Code0 activity has been fabricated; AGY evidence remains separate in `docs/AGY_DEVELOPMENT_LOG.md`.
- **Live cloud deployment**: Not deployed (no external host or Atlas credentials provided); local same-origin production mode is verified.
- **Release status**: Tagged as annotated pre-release **`v1.0.0-rc.1`** (not final `v1.0.0`) while Code0 remains unresolved.
