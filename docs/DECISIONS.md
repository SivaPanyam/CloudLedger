# Architecture Decision Records (ADRs)

## ADR-001: Minor-Unit INR Integer Arithmetic
- **Decision**: Store and compute all monetary figures in integer paise (`1 INR = 100 paise`) using `BigInt` for decimal parsing and half-up division.
- **Rationale**: Eliminates binary floating-point rounding drift (e.g., `19.99 * 100 = 1998.9999999999998`) and guarantees deterministic ledger totals, budget percentages, and forecast projections.
- **Consequences**: UI inputs use strict validation (`parseRupeesToMinor`) rejecting >2 decimals; formatting uses `BigInt` + `en-IN` grouping (`formatInr`).

## ADR-002: `Asia/Kolkata` (IST, +05:30) Reporting Boundaries
- **Decision**: Normalize all calendar dates (`YYYY-MM-DD`) and billing months (`YYYY-MM`) to `Asia/Kolkata` (`UTC+05:30`) using explicit millisecond offset arithmetic (`IST_OFFSET_MS = 330 * 60 * 1000`).
- **Rationale**: Ensures consistent midnight cutoffs regardless of server OS timezone (`UTC` in CI/cloud vs local developer machines). `2026-03-31T18:30:00.000Z` consistently maps to `2026-04-01` IST (`billingMonth = "2026-04"`).

## ADR-003: Express 5 + Mongoose 9 + Zod 4 + Tailwind CSS v4
- **Decision**: Standardize on Express 5 (native async error propagation, `/{*splat}` SPA fallback), Mongoose 9 (strict schemas & typed documents), Zod 4 (shared runtime validation patterns on client & server), and Tailwind CSS v4 via `@tailwindcss/vite`.
- **Rationale**: Eliminates Express 4 `asyncHandler` boilerplate, enforces strict runtime schema boundaries, and keeps frontend styling zero-config with native dark mode.

## ADR-004: `HttpOnly` JWT Cookie + Double-Submit CSRF over `localStorage` JWT
- **Decision**: Store HS256 JWTs in `HttpOnly`, `SameSite=Lax` cookies (`cl_auth`) paired with a `cl_csrf` / `X-CSRF-Token` double-submit check (and `Origin`/`Referer` fallback) and `tokenVersion` revocation.
- **Rationale**: Prevents XSS token exfiltration from `localStorage`, supports instant server-side session revocation on password rotation, and protects mutating endpoints against CSRF.

## ADR-005: Standalone MongoDB CSV Import Compensating Rollback
- **Decision**: Probe MongoDB `hello`/`ismaster` at connection time (`supportsTransactions()`). Use `session.withTransaction()` on replica sets / Atlas, and fall back to atomic `findOneAndUpdate` batch claiming (`pending -> committing`) plus chunked `insertMany` and compensating `ExpenseModel.deleteMany({ ownerId, importBatchId })` cleanup on standalone `mongod`.
- **Rationale**: Local developer machines and default Windows MongoDB installations commonly run standalone `mongod` without a replica set, where multi-document transactions throw `MongoServerError`. Compensating rollback keeps local and production behavior consistent without requiring complex local replica-set setup.

## ADR-006: Strict Deletion Blocking (`409 Conflict`) over Silent Cascade/Nullify
- **Decision**: Block hard deletion of Projects referenced by resources, expenses, or budgets (`409 PROJECT_IN_USE`), and block deletion or project reassignment of Resources referenced by expenses (`409 RESOURCE_REFERENCED_BY_EXPENSES`).
- **Rationale**: Silent cascades destroy historical FinOps ledger accuracy, while silent nullification breaks project/resource attribution. Archiving (`Project`) and terminating (`CloudResource`) preserve historical integrity.

## ADR-007: Resolve-Not-Delete Alert Lifecycle
- **Decision**: Transition alerts between `open`, `acknowledged`, and `resolved` (`spend_dropped`, `budget_increased`, `budget_archived`) and increment `reopenedCount` if a resolved threshold is crossed again—never deleting alert records and never resetting `acknowledged` back to `open` while still crossed.
- **Rationale**: Preserves an accurate governance audit trail and prevents alert fatigue when engineers have already acknowledged an active overrun.
