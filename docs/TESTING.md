# CloudLedger Testing Strategy & Verification

## 1. Test Pyramid

1. **Server Unit Tests (`server/tests/unit/`)**: Fast, pure-TypeScript tests for domain math, IST timezone conversions, budget threshold evaluation, run-rate forecasting, optimization rules, and CSV parsing/formula neutralization.
2. **Server Integration Tests (`server/tests/integration/`)**: Full Express 5 + Supertest + Mongoose 9 HTTP tests covering authentication, CSRF, body sanitization, multi-tenant isolation, project/resource referential integrity, CSV preview/dedup/commit, dashboard/analytics separation, and alert lifecycle.
3. **Client Unit & Component Tests (`client/src/tests/`)**: Vitest + jsdom + React Testing Library tests covering minor-unit INR formatting/parsing and core interactive UI flows (`LoginPage`, `OverviewPage`, `CsvImportPage`) with `QueryClientProvider`, `MemoryRouter`, and `ThemeProvider`.
4. **End-to-End Smoke Test (`client/e2e/smoke.spec.ts`)**: Playwright Chromium suite exercising the live browser workflow from registration through project/resource/expense/budget creation, analytics inspection, reload persistence, and logout.

---

## 2. MongoDB Test Harness (`server/tests/setup.ts`)

Integration tests use `mongodb-memory-server` with automatic local binary resolution and fallback:

1. Checks `process.env.MONGOMS_SYSTEM_BINARY`.
2. On Windows, automatically detects `C:\Program Files\MongoDB\Server\8.2\bin\mongod.exe` (MongoDB `8.2.6` verified locally) to avoid downloading duplicate binaries.
3. Calls `syncIndexes()` across all 8 Mongoose models before running tests.
4. If `MongoMemoryServer.create()` fails (for example, in restricted CI environments), falls back to `process.env.TEST_MONGODB_URI` or an isolated `mongodb://127.0.0.1:27017/cloudledger_test_<pid>` database and drops it on teardown.

In GitHub Actions (`.github/workflows/ci.yml`), a `mongo:8.0` service container runs on port `27017` with `TEST_MONGODB_URI=mongodb://127.0.0.1:27017/cloudledger_ci`.

---

## 3. Suites & Commands

| Suite | Command | Scope |
|---|---|---|
| Lint | `npm run lint` | ESLint 9 across `server/src`, `server/tests`, `client/src` |
| Typecheck | `npm run typecheck` | `tsc --noEmit` on server and client |
| Server Unit | `npm run test:unit --workspace=server` | `budget`, `csv`, `dates`, `forecast`, `money`, `optimization` |
| Server Integration | `npm run test:integration --workspace=server` | `auth`, `core`, `csv-import`, `dashboard-optimization`, `expenses-alerts`, `isolation`, `projects-resources` |
| Server All | `npm run test --workspace=server` | All 13 server test files |
| Client Tests | `npm run test --workspace=client` | `money`, `LoginPage`, `OverviewPage`, `CsvImportPage` |
| E2E Smoke (Playwright) | `npm run test:e2e --workspace=client` | Chromium smoke test against `http://localhost:5173` (requires API `:5000` + Vite `:5173` running) |
| Production Build | `npm run build` | `tsc` + `vite build` for client, `tsc` for server |

---

## 4. Latest Verified Results

Verified locally against Node.js and MongoDB `8.2.6` (`SystemBinary`):

- **Server (`npm run test --workspace=server`)**: **13 files passed, 47 tests passed** (exit code `0`)
  - Unit (`6` files, `29` tests): `budget.test.ts` (`4`), `money.test.ts` (`7`), `csv.test.ts` (`4`), `optimization.test.ts` (`3`), `dates.test.ts` (`6`), `forecast.test.ts` (`5`)
  - Integration (`7` files, `18` tests): `auth.test.ts` (`5`), `core.test.ts` (`3`), `csv-import.test.ts` (`3`), `dashboard-optimization.test.ts` (`2`), `expenses-alerts.test.ts` (`2`), `projects-resources.test.ts` (`2`), `isolation.test.ts` (`1`)
- **Client (`npm run test --workspace=client`)**: **4 files passed, 15 tests passed** (exit code `0`)
  - `money.test.ts` (`6`), `LoginPage.test.tsx` (`4`), `OverviewPage.test.tsx` (`3`), `CsvImportPage.test.tsx` (`2`)
- **Playwright E2E (`client/e2e/smoke.spec.ts`)**: Configured (`client/playwright.config.ts`, Chromium, `baseURL: http://localhost:5173`, `retries: 1`); requires manual execution against running dev/prod servers (`npm run dev` + `npm run test:e2e --workspace=client`).
