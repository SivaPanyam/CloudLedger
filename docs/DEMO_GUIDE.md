# CloudLedger Live Demonstration Guide (2–3 Minutes)

**Target Duration:** ~2 minutes 45 seconds  
**Prerequisites:** MongoDB running locally on `127.0.0.1:27017`, workspace seeded (`npm run seed`), and dev servers running (`npm run dev` or `.\scripts\dev.ps1`).  
**Demo Account:** `demo@cloudledger.local` / `DemoLedger@2026!`  
**App URL:** `http://localhost:5173`

---

## 1. Problem Statement & Solution Overview (`0:00 – 0:30`)

- **Problem:** Engineering teams managing workloads across AWS, Azure, GCP, and custom infrastructure frequently mix up **estimated recurring resource run-rates** with **actual billed expenditure**, lose accuracy to timezone drift across billing month boundaries, and lack lightweight budget threshold governance.
- **Solution Overview:** CloudLedger is a MERN + TypeScript FinOps ledger that enforces:
  - Strict separation between **Actual Expenditure** (`Expense`) and **Estimated Monthly Resource Cost** (`CloudResource`).
  - Minor-unit INR integer arithmetic (**paise**, `BigInt` half-up rounding) to eliminate IEEE-754 float drift.
  - Consistent `Asia/Kolkata` (`IST`, `+05:30`) reporting month boundaries.
- **Action:** Sign in at `/login` with the seeded demo account (`demo@cloudledger.local`).

---

## 2. FinOps Overview Dashboard (`0:30 – 0:55`)

- **Route:** `/` (`OverviewPage`)
- **Talk Track:**
  1. Point out the two separated top KPI cards: **Actual MTD Spend** (aggregated strictly from `Expense` records) vs **Estimated Monthly Resource Cost** (non-terminated `CloudResource` inventory).
  2. Highlight the **Provider Ledger: Actual vs Estimated** comparison table (`aws`, `azure`, `gcp`, `other`), multi-month spend-vs-budget chart, and recent immutable `ActivityLog` feed.
  3. Note that Indian numbering (`₹1,23,456.78`) and IST month labels are consistent end-to-end.

---

## 3. Register a Cloud Resource (`0:55 – 1:15`)

- **Route:** `/resources/new` (`ResourceFormPage`)
- **Action:**
  1. Select an active project (e.g., `Core Platform API`), enter resource name `prod-redis-cache`, provider `aws`, type `elasticache`, region `ap-south-1`, status `running`, and estimated monthly cost `8500.00` INR.
  2. Submit to persist via `POST /api/v1/resources`.
- **Key Point:** Show that Estimated Monthly Resource Cost updates on the inventory/overview, while **Actual Expenditure and budget utilization remain untouched** (accounting separation invariant).

---

## 4. Record an Expense & CSV Pipeline (`1:15 – 1:40`)

- **Route:** `/expenses/new` (`ExpenseFormPage`) and `/expenses/import` (`CsvImportPage`)
- **Action:**
  1. Record a manual expense under `Core Platform API` (`aws`, `compute`, `4500.00` INR, `incurredAt` = today) via `POST /api/v1/expenses`.
  2. Briefly open `/expenses/import` to show the two-stage CSV workflow: template download (`GET /api/v1/expenses/import/template`), staged preview with SHA-256 duplicate detection (`POST /api/v1/expenses/import/preview`), and atomic/compensating-rollback commit (`POST /api/v1/expenses/import/commit`), plus formula-safe CSV export (`GET /api/v1/expenses/export`).

---

## 5. Create a Monthly Budget & Demonstrate Alerts (`1:40 – 2:10`)

- **Routes:** `/budgets/new` (`BudgetFormPage`) and `/budgets` (`BudgetsPage`) / alert panel
- **Action:**
  1. Create a current-month INR budget scoped to a project (e.g., `Sandbox Lab` with a tight limit like `5000.00` INR and thresholds `[80, 90, 100]`), or record an expense that pushes an existing budget past `80%` / `100%`.
  2. Show the budget progress bar, crossed thresholds, and triggered alerts (`warning` at 80%, `high` at 90%, `critical` at 100%).
  3. Click **Acknowledge** (`PATCH /api/v1/alerts/:id/acknowledge`) to show the stateful alert lifecycle (`open` → `acknowledged`, never resetting back to `open` on subsequent expense updates, and auto-resolving with `spend_dropped` or `budget_increased` if utilization drops below the threshold).

---

## 6. Analytics, Forecast & Optimization (`2:10 – 2:30`)

- **Routes:** `/analytics` (`AnalyticsPage`) and `/optimization` (`OptimizationPage`)
- **Talk Track:**
  1. On `/analytics`, show daily/monthly IST spend charts, MoM delta, and the deterministic linear run-rate projection (`mtdActualMinor * daysInMonth / elapsedDays` via `BigInt` half-up division).
  2. On `/optimization`, highlight the 4 deterministic rules: `IDLE_RESOURCE` (100% upper bound), `EXPENSIVE_STOPPED` (100% upper bound), `LOW_UTILIZATION` (<20% measured within 14 days, 50% upper bound), and `PROJECT_CONCENTRATION` (`>=50%` single-project share, categorized separately as `governance` with `₹0.00` savings so governance flags never inflate savings totals).

---

## 7. Architecture, Verification & Honest Limitations (`2:30 – 2:45`)

- **Architecture Highlights:**
  - `HttpOnly` HS256 JWT cookie (`cl_auth`) + `tokenVersion` revocation on password change + double-submit CSRF (`cl_csrf` + `X-CSRF-Token`) + `sanitizeBody` NoSQL/prototype guard + Pino secret redaction.
  - Pure `server/src/domain/` engines decoupled from Mongoose/Express for fast deterministic testing.
- **Verified Local Test Results:**
  - `npm run lint` → exit `0`
  - `npm run typecheck` → exit `0`
  - `npm run test --workspace=server` → `13` files, `47` tests passed
  - `npm run test --workspace=client` → `4` files, `15` tests passed
  - `npm run build` → clean client + server production bundles
- **Honest V1 Limitations:**
  - Manual/CSV billing ingestion only (no live AWS Cost Explorer, Azure Cost Management, or GCP BigQuery Billing API sync in V1).
  - INR-only ledger (`currency: "INR"`, integer paise).
  - Linear MTD run-rate forecast (no ML seasonality).
  - Standalone `mongod` uses atomic batch claiming + compensating `deleteMany` rollback for CSV commits rather than replica-set snapshot transactions.
  - Code0 VS Code extension human sessions (`docs/AI_DEVELOPMENT_LOG.md`) and optional live cloud deployment remain pending human action.
