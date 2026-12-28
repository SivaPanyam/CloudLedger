# CloudLedger Architecture

## 1. Monorepo Structure

CloudLedger is an npm workspaces monorepo (`type: "module"`):

```text
CloudLedger/
├── .github/workflows/ci.yml   # GitHub Actions CI (Node 24.x, MongoDB 8.0 service)
├── client/                    # React 19 + Vite 6 + Tailwind v4 SPA
│   ├── e2e/                   # Playwright end-to-end smoke spec
│   └── src/
│       ├── components/        # Charts (Recharts) & accessible UI primitives
│       ├── hooks/             # AuthProvider (useAuth) & ThemeProvider (useTheme)
│       ├── lib/               # API client (CSRF-aware), money, dates, queryKeys, types
│       ├── pages/             # Route-level views (Overview, Projects, Resources, Expenses, Budgets, Analytics, Optimization, Activity, Settings)
│       └── tests/             # Vitest + React Testing Library unit/component suites
├── server/                    # Express 5 + Mongoose 9 REST API
│   ├── src/
│   │   ├── config/            # Env validation (Zod), MongoDB probe, Pino logger
│   │   ├── domain/            # Pure deterministic logic (money, dates, budget, forecast, optimization, csv)
│   │   ├── middleware/        # Auth, CSRF, rate limiters, Zod validation, sanitizeBody, errorHandler, requestId
│   │   ├── models/            # 8 Mongoose schemas & indexes
│   │   ├── routes/            # /api/v1 Express routers
│   │   ├── schemas/           # Zod request schemas
│   │   ├── seed/              # Deterministic PRNG demo workspace seeder
│   │   ├── services/          # Business workflows & MongoDB aggregations
│   │   └── utils/             # AppError helpers, regex escaping, JSON response envelopes
│   └── tests/
│       ├── unit/              # Pure domain engine tests
│       └── integration/       # Supertest + MongoDB API & tenant isolation tests
├── scripts/
│   ├── create-indexes.ts      # Synchronizes Mongoose indexes across all 8 models
│   └── dev.ps1                # Windows PowerShell local dev preflight & launcher
├── docs/                      # Technical & submission documentation
└── screenshots/               # Manual browser screenshot placeholders
```

---

## 2. Minor-Unit INR Integer Arithmetic

Floating-point IEEE-754 numbers (e.g., `19.99 * 100 = 1998.9999999999998`) are never used for currency storage or arithmetic:

- **Storage Unit**: Every monetary value (`amountMinor`, `estimatedMonthlyCostMinor`, `monthlyLimitMinor`, `potentialMonthlySavingsMinor`) is stored as a non-negative safe integer in **paise** (`1 INR = 100 paise`).
- **Strict Parsing (`parseRupeesToMinor`)**: Accepts only strings matching `/^(?:0|[1-9]\d*)(?:\.\d{1,2})?$/`, splits whole and fractional digits, pads to 2 digits, and computes `BigInt(whole) * 100n + BigInt(paddedFrac)`. Rejects leading zeros (`01.50`), commas, negatives, >2 decimal places, and values above `MAX_SINGLE_AMOUNT_MINOR` (`100_000_000_000` paise = ₹1,000 Cr).
- **Half-Up Division (`halfUpDivideBigInt`)**: Percentages, run-rate projections, and savings ratios perform `BigInt` multiplication and half-up division (`(numerator + denominator / 2n) / denominator`) before converting back to safe JS integers.
- **Display Formatting (`formatInr`, `formatCompactInr`)**: Uses `BigInt` division + `Intl.NumberFormat('en-IN')` for exact Indian numbering (`₹1,23,456.78`) and compact chart axis labels (`K`, `L`, `Cr`).

---

## 3. IST (`Asia/Kolkata`, +05:30) UTC Boundary Rules

All billing months and daily expenditure rollups use `Asia/Kolkata` (`IST_OFFSET_MS = 330 * 60 * 1000`):

- **Date Ingestion (`parseIstDateToUtc`)**: A `YYYY-MM-DD` calendar date maps to `00:00:00.000+05:30` in UTC (`Date.UTC(y, m - 1, d) - IST_OFFSET_MS`).
- **Billing Month Derivation (`getIstMonthKey`)**: An expense's `billingMonth` (`YYYY-MM`) is computed by shifting `incurredAt` by `+330 minutes` and extracting `UTCYear-UTCMonth`.
- **Month Range Bounds (`getIstMonthBoundsUtc`)**: Month queries span `[startUtc, endUtcExclusive)`, where `startUtc` is `YYYY-MM-01T00:00:00.000+05:30` (`YYYY-(MM-1)-lastDayT18:30:00.000Z`) and `endUtcExclusive` is the first instant of the following IST month.
- **Elapsed Days (`getElapsedDaysInIstMonth`)**: Returns `daysInMonth` for closed months, `0` for future months, and the current IST day of month (`1..daysInMonth`) for the active month.

---

## 4. Cost Accounting Invariants (Actual vs Estimated)

CloudLedger enforces a hard boundary between two distinct financial concepts:

1. **Actual Expenditure (`Expense` collection)**: Recorded historical or current-month charges (`amountMinor >= 1`), sourced from manual forms, CSV imports, or demo seed. Budgets, budget utilization, alerts, MoM spend comparisons, and run-rate forecasts aggregate **only** `Expense` documents.
2. **Estimated Monthly Resource Cost (`CloudResource` collection)**: Provisioned capacity run-rate (`estimatedMonthlyCostMinor >= 0`) across non-terminated resources (`running`, `idle`, `stopped`). Resource creation or edits **never** write to `Expense` or trigger budget alerts.

Both metrics are displayed side-by-side in separate KPI cards and the `Provider Ledger: Actual vs Estimated` matrix on the Overview page (`OverviewPage.tsx`).

---

## 5. Run-Rate Forecast Formula

`calculateMonthEndForecast` (`server/src/domain/forecast.ts`) evaluates deterministic IST projections:

- **Invalid inputs** (`!isValidMonthKey`, negative/non-integer actuals, invalid `Date`): `basis = 'invalid'`, `projectedMonthEndMinor = null`.
- **Future month** (`monthKey > currentIstMonth` or `elapsedDays === 0`): `basis = 'future_month'`, `projectedMonthEndMinor = null`.
- **Closed month** (`monthKey < currentIstMonth`): `basis = 'closed_month'`, `projectedMonthEndMinor = mtdActualMinor`, `dailyAverageMinor = halfUpDivide(mtdActualMinor, daysInMonth)`.
- **Current active month** (`monthKey === currentIstMonth`): `basis = 'run_rate'`:
  - `dailyAverageMinor = halfUpDivideBigInt(BigInt(mtdActualMinor), BigInt(elapsedDays))`
  - `projectedMonthEndMinor = halfUpDivideBigInt(BigInt(mtdActualMinor) * BigInt(daysInMonth), BigInt(elapsedDays))`
  - `remainingBudgetMinor = max(0, monthlyLimitMinor - mtdActualMinor)` (when budget limit is provided)
  - `forecastOverspendMinor = max(0, projectedMonthEndMinor - monthlyLimitMinor)`

---

## 6. Optimization Engine Rules

`generateOptimizationRecommendations` (`server/src/domain/optimization.ts`) applies four mutually exclusive resource rules plus a project concentration governance rule:

| Rule Code | Category | Target | Condition | Upper-Bound Savings |
|---|---|---|---|---|
| `IDLE_RESOURCE` | `cost_savings` (`high`) | Resource | `status === 'idle'` and `monthlyCostMinor > 0` | `100%` of `monthlyCostMinor` |
| `EXPENSIVE_STOPPED` | `cost_savings` (`high`) | Resource | `status === 'stopped'` and `monthlyCostMinor > 0` | `100%` of `monthlyCostMinor` |
| `LOW_UTILIZATION` | `cost_savings` (`medium`) | Resource | `status === 'running'`, `monthlyCostMinor > 0`, `0 <= utilizationPct < threshold` (default `20%`), and `utilizationMeasuredAt` within the last `14 days` | `50%` of `monthlyCostMinor` (half-up) |
| `PROJECT_CONCENTRATION` | `governance` (`low`) | Project | `>= 2` active projects and a single project accounts for `>= 50%` of total monthly spend | `0` (`savingsUpperBoundPct = 0`) |

Each resource triggers at most one rule, and governance concentration flags never inflate `totalPotentialMonthlySavingsMinor`.

---

## 7. Alert Lifecycle

Alerts are keyed uniquely by `{ budgetId, month, threshold }` (`80` -> `warning`, `90` -> `high`, `100` -> `critical`) and recomputed whenever expenses are created, updated, deleted, CSV-imported, or when a budget limit/thresholds/active status changes:

- **Crossed threshold**: Creates an `open` alert (`read: false`). If an existing alert was `resolved`, it transitions back to `open` (`read: false`, `resolvedAt: null`, `resolvedReason: null`, `reopenedCount += 1`). If it is already `acknowledged`, it **remains `acknowledged`** and updates `actualSpendLatestMinor` and message copy without resetting acknowledgment.
- **No longer crossed**: Transitions `open` or `acknowledged` alerts to `resolved` (`resolvedAt = now`, `resolvedReason = 'spend_dropped' | 'budget_increased'`).
- **Budget deactivated/archived**: Resolves active alerts with `resolvedReason = 'budget_archived'`.
- Alerts are never deleted on expense edits or budget updates, preserving audit history.

---

## 8. Deletion Policies

CloudLedger rejects destructive cascades that would silently orphan financial audit records:

- **Projects (`deleteProject`)**: Blocked with `409 PROJECT_IN_USE` if any `CloudResource`, `Expense`, or `Budget` references `projectId`. Users archive projects (`status: 'archived'`) instead.
- **Cloud Resources (`deleteResource` / `updateResource`)**: Blocked with `409 RESOURCE_REFERENCED_BY_EXPENSES` if any `Expense` references `resourceId` (also blocks reassigning `projectId`). Users transition resources to `status: 'terminated'` instead.
- **Budgets**: Supports `POST/PATCH /:id/deactivate` (and `/archive`) which marks `active: false` and resolves open alerts, or `DELETE /:id` when removing an unused budget.

---

## 9. Non-Transactional CSV Import Fallback

During server startup (`connectDb`), `db.ts` probes MongoDB (`hello` / `ismaster`) for replica-set (`setName`) or sharded (`isdbgrid`) transaction support:

1. **Preview (`POST /api/v1/expenses/import/preview`)**: Parses up to `2 MiB` / `5,000` rows, validates fields and active project names, computes SHA-256 `dedupHash` per row against both in-CSV duplicates and existing `Expense` documents, and stages an `ImportBatch` with a 30-minute TTL (`expiresAt`).
2. **Commit (`POST /api/v1/expenses/import/commit`)**:
   - **With Transactions**: Atomically claims batch (`pending -> committing`), inserts chunks of `250` expenses inside `session.withTransaction()`, and marks `committed` (`24h` TTL).
   - **Standalone MongoDB Fallback**: Uses atomic `findOneAndUpdate` (`status: 'pending' -> 'committing'`) to prevent concurrent double-commits, inserts chunks of `250` expenses, and if any chunk fails, executes compensating cleanup (`ExpenseModel.deleteMany({ ownerId, importBatchId })`) and marks the batch `failed` with `failureReason`.

---

## 10. Same-Origin Express 5 Deployment

In `NODE_ENV=production`:
- Express mounts all REST routers under `/api/v1` and returns a JSON `404 NOT_FOUND` for any unmatched `/api/*` path.
- If `client/dist/index.html` exists, Express serves `client/dist` via `express.static` and falls back to `index.html` on `/{*splat}` (Express 5 `path-to-regexp` syntax) so client-side React Router paths work cleanly on hard refresh with same-origin cookies.
