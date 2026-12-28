# CloudLedger Submission Checklist

All items below are audited strictly against observed files and command outputs. Items requiring manual human interaction outside the repository are marked `[ ]`.

## Engineering & Implementation
- [x] Monorepo workspaces (`client/`, `server/`, `scripts/`) with TypeScript `strict: true`
- [x] Auth & session security (`bcryptjs` 12 rounds + 72-byte guard, HS256 `HttpOnly` JWT cookie, `tokenVersion` revocation, double-submit CSRF)
- [x] Auth password parity alias: both `POST /api/v1/auth/change-password` and `PATCH /api/v1/auth/password` wired to identical middleware/handler
- [x] Multi-tenant data isolation enforced across all services and verified by `server/tests/integration/isolation.test.ts`
- [x] Minor-unit INR integer paise arithmetic (`BigInt`) and `Asia/Kolkata` (`IST`, +05:30) boundary math
- [x] Strict accounting separation between Actual Expenditure (`Expense`) and Estimated Monthly Resource Cost (`CloudResource`)
- [x] Two-stage CSV expense import (template, preview, SHA-256 deduplication, transaction or compensating rollback commit) and formula-safe CSV export
- [x] Monthly scoped budgets (`80%`, `90%`, `100%`) and stateful alert lifecycle (`open`, `acknowledged`, `resolved`, reopen)
- [x] Deterministic IST run-rate forecasting and 4-rule optimization engine
- [x] React 19 + Tailwind v4 responsive UI with light/dark mode, Recharts visualizations, and accessible UI states
- [x] Idempotent demo seed (`npm run seed` / `POST /api/v1/settings/demo-reset`)
- [x] GitHub Actions CI workflow (`.github/workflows/ci.yml`) on Node `24.x` with MongoDB `8.0` service

## Automated Verification
- [x] `npm run lint` passes with exit code `0`
- [x] `npm run typecheck` passes with exit code `0`
- [x] `npm run test --workspace=server` passes (`13` files, `47` tests, exit code `0`)
- [x] `npm run test --workspace=client` passes (`4` files, `15` tests, exit code `0`)
- [x] `npm run build` compiles both client and server bundles cleanly

## Documentation
- [x] `README.md`, `docs/ARCHITECTURE.md`, `docs/API.md`, `docs/DATA_MODEL.md`, `docs/SECURITY.md`, `docs/TESTING.md`, `docs/DECISIONS.md`, `docs/LIMITATIONS.md`, `docs/AI_DEVELOPMENT_LOG.md`, `screenshots/README.md`
- [x] Windows dev helper script `scripts/dev.ps1`
- [x] Playwright config (`client/playwright.config.ts`) and smoke spec (`client/e2e/smoke.spec.ts`)

## Pending Human Actions
- [ ] Run Playwright E2E smoke test (`npm run test:e2e --workspace=client`) against live local dev/prod servers (`npm run dev`)
- [ ] Complete 5 Code0 VS Code extension (`frigga.code0`) interactive sessions and replace `[PENDING HUMAN CODE0 SESSION]` placeholders in `docs/AI_DEVELOPMENT_LOG.md`
- [ ] Capture real browser screenshots per `screenshots/README.md`
- [ ] (Optional) Deploy production build to cloud hosting and record live URL
