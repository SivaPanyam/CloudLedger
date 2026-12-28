# CloudLedger

> **Understand your cloud. Control your costs.**

CloudLedger is a full-stack multi-cloud FinOps governance and cost-ledger platform built with the MERN stack and TypeScript. It gives engineering and finance teams an auditable Indian Rupee (INR) expense ledger, an independent cloud resource inventory, automated threshold-based budget alerting, deterministic IST month-end run-rate forecasting, and explainable cost-optimization rules.

GitHub Repository: `https://github.com/SivaPanyam/CloudLedger.git`

---

## Problem Statement

Engineering teams running workloads across AWS, Azure, GCP, and custom infrastructure frequently conflate **estimated recurring resource prices** with **actual billed expenditure**, struggle with timezone boundary drift when reconciling billing months, and lack deterministic budget-threshold governance without adopting heavyweight enterprise SaaS tooling.

CloudLedger solves this by enforcing strict financial separation between **Actual Expenditure** (recorded invoices/manual entries/CSV imports in minor-unit integer paise) and **Estimated Monthly Resource Cost** (provisioned inventory capacity), anchored consistently to `Asia/Kolkata` (`IST`, UTC+05:30).

---

## Core Features

- **Workspace Authentication & Session Hardening**: Email/password registration and login using `bcryptjs` (12 rounds, 72-byte UTF-8 guard), `HttpOnly` HS256 JWT cookies (`cl_auth`), `tokenVersion` revocation on password change, and double-submit CSRF protection (`cl_csrf` + `X-CSRF-Token`).
- **Project Cost Centers**: Active/archived project lifecycle with normalized case-insensitive uniqueness per workspace and strict deletion blocking when referenced.
- **Cloud Resource Inventory**: Multi-provider inventory (`aws`, `azure`, `gcp`, `other`) tracking operational state (`running`, `idle`, `stopped`, `terminated`), estimated monthly cost in minor units, utilization telemetry, and tags.
- **Actual Expense Ledger & CSV Pipeline**: Manual expense entry plus a two-stage CSV import pipeline (`preview` with SHA-256 deduplication and row-level error reporting, followed by `commit` with transaction or compensating rollback) and formula-safe RFC-4180 CSV export.
- **Monthly Budgets & Alert Lifecycle**: Scoped monthly INR budgets (global, project, or provider+project) with configurable `80%`, `90%`, and `100%` thresholds and stateful alert transitions (`open`, `acknowledged`, `resolved`, and automatic reopening).
- **Analytics, Run-Rate Forecast & Optimization**: 6-month trends, provider/category/project breakdowns, BigInt half-up IST run-rate projections, and deterministic optimization rules (`IDLE_RESOURCE`, `EXPENSIVE_STOPPED`, `LOW_UTILIZATION`, `PROJECT_CONCENTRATION`).
- **Audit Activity Log & Dark Mode**: Immutable workspace audit trail and persistent light/dark UI theme.

---

## Screenshots

Real browser screenshots captured from the production same-origin build (`http://localhost:5000`) seeded with the demo workspace via [`scripts/capture-screenshots.mjs`](scripts/capture-screenshots.mjs) (`0` console errors, `0` page errors, `0` failed requests, `0` horizontal overflow issues across `1440×900`, `1280×800`, `768×1024`, and `390×844`). See [`screenshots/README.md`](screenshots/README.md) for all 12 captured PNGs.

### FinOps Overview Dashboard (Light & Dark Mode)
![FinOps Overview Dashboard](screenshots/01-dashboard.png)

![Dark Mode Dashboard](screenshots/09-dark-mode.png)

### Spending Analytics & Run-Rate Forecast
![Spending Analytics and Run-Rate Forecast](screenshots/06-analytics.png)

### Cloud Resource Inventory & Budget Governance
![Cloud Resource Inventory](screenshots/02-resource-inventory.png)

![Monthly Budget Management](screenshots/05-budget-management.png)

### Responsive Mobile View (`390×844`)
![Mobile Dashboard](screenshots/10-mobile-dashboard.png)

---

## Architecture Overview

```mermaid
flowchart LR
  Browser["React 19 + Vite SPA\n(TanStack Query, Recharts, Tailwind v4)"]
  API["Express 5 API (/api/v1)\nHelmet, CORS, Rate Limit, CSRF, Auth, Zod"]
  Domain["Pure Domain Engines\nINR Paise Math, IST Dates, Forecast, CSV, Optimization"]
  Services["Service Layer\nAuth, Projects, Resources, Expenses, Budgets, Alerts, Import"]
  DB[("MongoDB 8.x\n8 Mongoose 9 Collections")]

  Browser -- "Same-origin / Vite proxy\nHttpOnly JWT + X-CSRF-Token" --> API
  API --> Services
  Services --> Domain
  Services --> DB
```

See [`docs/ARCHITECTURE.md`](docs/ARCHITECTURE.md) for full invariants and formulas.

---

## Tech Stack

| Layer | Technologies |
|---|---|
| **Frontend** | React 19, TypeScript 5.8, Vite 6, Tailwind CSS v4, React Router 7, TanStack Query 5, React Hook Form 7, Zod 4, Recharts 2, Lucide React, Sonner |
| **Backend** | Node.js (>=22.12, 24.x CI), Express 5, TypeScript 5.8, Mongoose 9, Zod 4, `bcryptjs` 3, `jsonwebtoken` 9, `csv-parse` 6, `multer` 2, `helmet` 8, `express-rate-limit` 8, `pino` 10 |
| **Database** | MongoDB 8.x (standalone or replica set) |
| **Testing & Quality** | Vitest 3, React Testing Library 16, Supertest 7, `mongodb-memory-server` 10, Playwright 1.52, ESLint 9, Prettier 3 |

---

## Prerequisites

- **Node.js**: `>= 22.12.0` (`24.x` used in CI)
- **npm**: bundled with Node.js (npm workspaces monorepo)
- **MongoDB**: Local MongoDB 8.x Community Server (`127.0.0.1:27017`) or a MongoDB Atlas connection string

---

## Installation

```bash
git clone https://github.com/SivaPanyam/CloudLedger.git
cd CloudLedger
npm install
```

Copy the environment template and configure secrets before production use:

```bash
cp .env.example .env
```

---

## Environment Variables

| Variable | Required | Default | Description |
|---|---|---|---|
| `NODE_ENV` | No | `development` | `development`, `test`, or `production` |
| `PORT` | No | `5000` | Express HTTP listen port |
| `MONGODB_URI` | Prod: Yes | `mongodb://127.0.0.1:27017/cloudledger` | MongoDB connection URI |
| `JWT_SECRET` | Prod: Yes | Dev-only fallback | HS256 signing secret (min 32 chars in production) |
| `JWT_EXPIRES_IN` | No | `7d` | JWT expiration duration |
| `ALLOWED_ORIGINS` | No | `http://localhost:5173,http://localhost:5000` | Comma-separated CORS / CSRF allowed origins |
| `TRUST_PROXY` | No | `false` | Set `true` behind a reverse proxy (`trust proxy = 1`) |
| `LOG_LEVEL` | No | `info` | Pino log level (`fatal`, `error`, `warn`, `info`, `debug`, `trace`, `silent`) |
| `DEMO_USER_EMAIL` | No | `demo@cloudledger.local` | Seeded demo user email & `/settings/demo-reset` target |
| `DEMO_USER_PASSWORD` | No | `DemoLedger@2026!` | Seeded demo user password |
| `MONGOMS_SYSTEM_BINARY` | No | Empty | Optional path to local `mongod` binary for `mongodb-memory-server` tests |

---

## MongoDB Setup

### Local MongoDB
1. Install MongoDB Community Server (8.x recommended) and ensure the `mongod` service is listening on `127.0.0.1:27017`.
2. Leave `MONGODB_URI=mongodb://127.0.0.1:27017/cloudledger` in `.env`.
3. Optionally synchronize indexes explicitly:
   ```bash
   npm run indexes --workspace=server
   ```

### MongoDB Atlas
1. Create a free M0 cluster on MongoDB Atlas and configure network access + database user credentials.
2. Set `MONGODB_URI` in `.env` to your `mongodb+srv://...` connection string.
3. CloudLedger automatically detects replica-set transaction support via `hello` / `ismaster` and uses native multi-document transactions on Atlas while falling back safely to compensating rollback on standalone local `mongod`.

---

## Running Locally

### Development Mode (Vite `:5173` + Express `:5000`)
```bash
npm run dev
```
Or on Windows PowerShell (with Node & MongoDB preflight checks):
```powershell
.\scripts\dev.ps1
```
Open `http://localhost:5173` in your browser. Vite proxies `/api/*` requests to `http://localhost:5000`.

### Production Build & Same-Origin Start
```bash
npm run build
NODE_ENV=production PORT=5000 MONGODB_URI="mongodb://127.0.0.1:27017/cloudledger" JWT_SECRET="your-64-char-secret" npm start --workspace=server
```
In production, Express serves `client/dist` directly on the same origin.

---

## Demo Seed Command

Populate an idempotent multi-cloud demo workspace (projects, resources, expenses across recent IST months, budgets, and triggered alerts):

```bash
npm run seed
```

Default seeded local demo account (`.env.example` matches `server/src/seed/demoSeed.ts`; configurable via `DEMO_USER_EMAIL` / `DEMO_USER_PASSWORD`):
- **Email**: `demo@cloudledger.local`
- **Password**: `DemoLedger@2026!`

---

## Testing & Verification Commands

Verified locally against Node.js and MongoDB `8.2.6`:
- **49 server tests** (`29` unit + `20` integration across `13` Vitest files against MongoDB `8.2.6`)
- **15 client tests** (`4` Vitest + React Testing Library files)
- **1 live Playwright E2E smoke test** (`client/e2e/smoke.spec.ts` in Chromium against production same-origin Express 5 + MongoDB `8.2.6`)
- **Browser & responsive verification** (`scripts/capture-screenshots.mjs`): **0 console errors / 0 page errors / 0 failed requests / 0 overflow issues** across `1440×900`, `1280×800`, `768×1024`, and `390×844`

```bash
# Lint across workspaces
npm run lint

# Typecheck server and client
npm run typecheck

# Run all 49 server unit + integration tests
npm run test:server

# Run server unit tests only (29 tests)
npm run test:unit --workspace=server

# Run server integration tests only (20 tests)
npm run test:integration --workspace=server

# Run 15 client Vitest + React Testing Library tests
npm run test:client

# Run Playwright E2E smoke test (against live dev or production servers)
npm run test:e2e --workspace=client

# Build client and server bundles
npm run build
```

---

## API Overview

All REST endpoints are mounted under `/api/v1` and return a consistent `{ success, data, meta }` or `{ success, error, requestId }` JSON envelope. See [`docs/API.md`](docs/API.md) and the OpenAPI 3.1.0 specification in [`docs/openapi.yaml`](docs/openapi.yaml) for the complete endpoint reference.

---

## Documentation Suite

- [`docs/ARCHITECTURE.md`](docs/ARCHITECTURE.md) — Monorepo layout, minor-unit math, IST boundaries, accounting invariants, forecast/optimization logic, and deployment model
- [`docs/API.md`](docs/API.md) — Complete `/api/v1` REST endpoint catalog, envelopes, error codes, and pagination
- [`docs/openapi.yaml`](docs/openapi.yaml) — OpenAPI 3.1.0 contract (`38` paths, `55` operations)
- [`docs/DATA_MODEL.md`](docs/DATA_MODEL.md) — All 8 Mongoose collections, schemas, indexes, and deletion policies
- [`docs/SECURITY.md`](docs/SECURITY.md) — Authentication, CSRF, rate limiting, NoSQL sanitization, CSV neutralization, and redaction
- [`docs/TESTING.md`](docs/TESTING.md) — Test pyramid, MongoDB test harness, Playwright setup, and latest verified runs
- [`docs/DECISIONS.md`](docs/DECISIONS.md) — Architecture Decision Records (ADRs)
- [`docs/LIMITATIONS.md`](docs/LIMITATIONS.md) — Known V1 scope boundaries and pending human steps
- [`docs/DEMO_GUIDE.md`](docs/DEMO_GUIDE.md) — 2–3 minute live demonstration script
- [`docs/INTERVIEW_PREPARATION.md`](docs/INTERVIEW_PREPARATION.md) — Technical architecture overview and interview Q&A
- [`docs/RELEASE_NOTES.md`](docs/RELEASE_NOTES.md) — `v1.0.0-rc.1` release candidate summary and audit fixes
- [`docs/AGY_DEVELOPMENT_LOG.md`](docs/AGY_DEVELOPMENT_LOG.md) — Antigravity (AGY) engineering & verification log
- [`docs/AI_DEVELOPMENT_LOG.md`](docs/AI_DEVELOPMENT_LOG.md) — Code0 VS Code extension log template (pending human Code0 session)
- [`docs/SUBMISSION_CHECKLIST.md`](docs/SUBMISSION_CHECKLIST.md) — Acceptance criteria mapped truthfully to verified vs pending human steps
- [`docs/FINAL_ASSESSMENT_REPORT.md`](docs/FINAL_ASSESSMENT_REPORT.md) — Comprehensive engineering, security, testing, UX, and submission readiness report

---

## Known Limitations & Pending Human Steps

- **Manual Cloud Inventory**: V1 tracks cloud resources and expenses via manual forms and CSV imports without live AWS/Azure/GCP billing API polling.
- **INR-Only Ledger**: All currency amounts are stored and reported exclusively in INR minor units (paise).
- **Linear Run-Rate Forecast (Not ML)**: Month-end projections use a deterministic linear MTD run-rate (`mtdActualMinor * daysInMonth / elapsedDays`) rather than machine learning or seasonality modeling.
- **Code0 Human Step Pending**: Integration evidence from the mandatory Code0 VS Code extension (`frigga.code0`) requires a manual human IDE session and remains pending in [`docs/AI_DEVELOPMENT_LOG.md`](docs/AI_DEVELOPMENT_LOG.md).
- **Live Cloud Deployment Pending**: Production same-origin serving (`client/dist` via Express 5) is verified locally; live cloud hosting remains pending deployment.

---

## License

See [`LICENSE`](LICENSE).
