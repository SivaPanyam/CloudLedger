# CloudLedger REST API Reference (`/api/v1`)

All endpoints are served under `/api/v1`. Authenticated routes require the `cl_auth` `HttpOnly` cookie, and mutating endpoints (`POST`, `PATCH`, `DELETE`) require double-submit CSRF (`cl_csrf` cookie + `X-CSRF-Token` header) or a verified allowed `Origin`/`Referer` fallback.

---

## Response Envelope

### Success
```json
{
  "success": true,
  "data": {},
  "meta": {
    "page": 1,
    "limit": 20,
    "total": 42,
    "totalPages": 3,
    "hasNextPage": true,
    "hasPrevPage": false
  }
}
```
(`meta` is omitted on non-paginated responses.)

### Error
```json
{
  "success": false,
  "error": {
    "code": "VALIDATION_ERROR",
    "message": "Validation failed",
    "details": {}
  },
  "requestId": "uuid-v4"
}
```

---

## Pagination

Paginated list endpoints accept `page` (default `1`, min `1`) and `limit` (default `20`, max `100`) and return `meta`:

| Field | Type | Description |
|---|---|---|
| `page` | `number` | Current 1-based page |
| `limit` | `number` | Page size |
| `total` | `number` | Total matching documents |
| `totalPages` | `number` | `0` when `total === 0`, otherwise `ceil(total / limit)` |
| `hasNextPage` | `boolean` | `page < totalPages` |
| `hasPrevPage` | `boolean` | `page > 1 && totalPages > 0` |

---

## Endpoints

### Health
| Method | Path | Auth | CSRF | Description |
|---|---|---|---|---|
| `GET` | `/api/v1/health` | No | No | Liveness check (`status`, `uptimeSeconds`, `timestamp`) |
| `GET` | `/api/v1/ready` | No | No | Readiness check (`db: "connected"`, `transactionsSupported`; `503 NOT_READY` if disconnected) |

### Authentication & Profile (`/api/v1/auth`)
| Method | Path | Auth | CSRF | Description |
|---|---|---|---|---|
| `GET` | `/api/v1/auth/csrf` | No | No | Issues `cl_csrf` cookie and returns `{ csrfToken }` |
| `POST` | `/api/v1/auth/register` | No | Origin check | Creates user, sets `cl_auth` + `cl_csrf` cookies (`201`) |
| `POST` | `/api/v1/auth/login` | No | Origin check | Authenticates user, sets `cl_auth` + `cl_csrf` cookies (`200`) |
| `POST` | `/api/v1/auth/logout` | No | Yes | Clears `cl_auth` and `cl_csrf` cookies |
| `GET` | `/api/v1/auth/me` | Yes | No | Returns current authenticated user profile |
| `PATCH` | `/api/v1/auth/me` | Yes | Yes | Updates `name` and/or IANA `timezone` |
| `POST` | `/api/v1/auth/change-password` | Yes | Yes | Verifies `currentPassword`, updates password, bumps `tokenVersion`, rotates cookies |
| `PATCH` | `/api/v1/auth/password` | Yes | Yes | Parity alias calling the exact same middleware & handler as `POST /change-password` |

### Projects (`/api/v1/projects`)
| Method | Path | Auth | CSRF | Description |
|---|---|---|---|---|
| `GET` | `/api/v1/projects` | Yes | No | Lists projects (`status`, `search`, `sort`, `page`, `limit`) |
| `POST` | `/api/v1/projects` | Yes | Yes | Creates project (`name`, optional `description`) (`201`) |
| `GET` | `/api/v1/projects/:id` | Yes | No | Fetches single owned project |
| `PATCH` | `/api/v1/projects/:id` | Yes | Yes | Updates project `name` / `description` |
| `POST` / `PATCH` | `/api/v1/projects/:id/archive` | Yes | Yes | Archives project (`status: "archived"`) |
| `POST` / `PATCH` | `/api/v1/projects/:id/restore` | Yes | Yes | Restores archived project (`status: "active"`) |
| `DELETE` | `/api/v1/projects/:id` | Yes | Yes | Deletes unreferenced project (`409 PROJECT_IN_USE` if referenced) |

### Cloud Resources (`/api/v1/resources`)
| Method | Path | Auth | CSRF | Description |
|---|---|---|---|---|
| `GET` | `/api/v1/resources` | Yes | No | Lists resources (`projectId`, `provider`, `status`, `search`, `sortBy`, `sortOrder`, `page`, `limit`) |
| `POST` | `/api/v1/resources` | Yes | Yes | Creates cloud resource (`201`) |
| `GET` | `/api/v1/resources/:id` | Yes | No | Fetches single owned resource |
| `PATCH` | `/api/v1/resources/:id` | Yes | Yes | Updates resource fields, status, utilization, or unreferenced `projectId` |
| `DELETE` | `/api/v1/resources/:id` | Yes | Yes | Deletes unreferenced resource (`409 RESOURCE_REFERENCED_BY_EXPENSES` if linked to expenses) |

### Expenses & CSV Import/Export (`/api/v1/expenses`)
| Method | Path | Auth | CSRF | Description |
|---|---|---|---|---|
| `GET` | `/api/v1/expenses/import/template` | Yes | No | Downloads sample CSV template (`text/csv`) |
| `POST` | `/api/v1/expenses/import/preview` | Yes | Yes | Multipart `file` upload (`<=2 MiB`, `<=5000` rows); validates & stages `ImportBatch` |
| `POST` | `/api/v1/expenses/import/commit` | Yes | Yes | Commits staged `batchId` (`skipDuplicates`), recomputes alerts |
| `GET` | `/api/v1/expenses/summary` | Yes | No | Aggregates actual expenses for a `month` by provider, category, and project |
| `GET` | `/api/v1/expenses/export` | Yes | No | Downloads formula-safe RFC-4180 CSV matching filter query |
| `GET` | `/api/v1/expenses` | Yes | No | Lists expenses (`month`, `projectId`, `provider`, `category`, `source`, `search`, `sortBy`, `sortOrder`, `page`, `limit`) |
| `POST` | `/api/v1/expenses` | Yes | Yes | Records manual expense (`201`) and recomputes affected budget alerts |
| `GET` | `/api/v1/expenses/:id` | Yes | No | Fetches single owned expense |
| `PATCH` | `/api/v1/expenses/:id` | Yes | Yes | Updates expense and recomputes alerts for old & new scopes |
| `DELETE` | `/api/v1/expenses/:id` | Yes | Yes | Deletes expense and recomputes affected budget alerts |

### Budgets (`/api/v1/budgets`)
| Method | Path | Auth | CSRF | Description |
|---|---|---|---|---|
| `GET` | `/api/v1/budgets` | Yes | No | Lists budgets enriched with actual spend, utilization %, crossed thresholds, and forecast |
| `POST` | `/api/v1/budgets` | Yes | Yes | Creates monthly budget (`201`) and evaluates initial alerts |
| `GET` | `/api/v1/budgets/:id` | Yes | No | Fetches single enriched budget |
| `PATCH` | `/api/v1/budgets/:id` | Yes | Yes | Updates `name`, `monthlyLimitMinor`, `thresholdPercentages`, `active` |
| `POST` / `PATCH` | `/api/v1/budgets/:id/deactivate` | Yes | Yes | Deactivates budget (`active: false`) and resolves open alerts |
| `POST` / `PATCH` | `/api/v1/budgets/:id/archive` | Yes | Yes | Alias for `/deactivate` |
| `DELETE` | `/api/v1/budgets/:id` | Yes | Yes | Deletes budget |

### Alerts & Activity (`/api/v1/alerts`, `/api/v1/activity`)
| Method | Path | Auth | CSRF | Description |
|---|---|---|---|---|
| `GET` | `/api/v1/alerts` | Yes | No | Lists alerts (`status`, `read`, `month`, `severity`, `page`, `limit`) with `meta.unreadCount` |
| `PATCH` | `/api/v1/alerts/:id/read` | Yes | Yes | Marks alert as `read: true` |
| `PATCH` | `/api/v1/alerts/:id/acknowledge` | Yes | Yes | Sets `status: "acknowledged"` (and `read: true`) |
| `GET` | `/api/v1/activity` | Yes | No | Lists immutable workspace `ActivityLog` entries (`entityType`, `page`, `limit`) |

### Dashboard, Analytics, Optimization & Settings
| Method | Path | Auth | CSRF | Description |
|---|---|---|---|---|
| `GET` | `/api/v1/dashboard/summary` | Yes | No | Overview KPIs (actual spend vs estimated resources, budgets, alerts, optimization preview, activity) |
| `GET` | `/api/v1/dashboard/trends` | Yes | No | Multi-month (`months`) actual spend vs budget limit trend |
| `GET` | `/api/v1/dashboard/provider-breakdown` | Yes | No | Per-provider actual spend alongside estimated monthly resource cost |
| `GET` | `/api/v1/analytics/spending` | Yes | No | Daily/monthly spend series, category & provider shares, and MoM delta |
| `GET` | `/api/v1/analytics/forecast` | Yes | No | Deterministic IST month-end run-rate projection |
| `GET` | `/api/v1/analytics/projects` | Yes | No | Per-project actual spend, estimated resource cost, budget limit, and utilization |
| `GET` | `/api/v1/optimization/recommendations` | Yes | No | Deterministic savings & concentration risk recommendations (`month`, `lowUtilizationThreshold`) |
| `POST` | `/api/v1/settings/demo-reset` | Yes | Yes | Re-seeds demo data for the authenticated user (restricted in production to `DEMO_USER_EMAIL` unless `ALLOW_PROD_SEED=true`) |

---

## Common Error Codes

| HTTP Status | Error Code(s) | Cause |
|---|---|---|
| `400` | `BAD_REQUEST`, `VALIDATION_ERROR`, `INVALID_ID`, `INVALID_JSON`, `INVALID_BODY_KEY`, `INVALID_CSV_HEADER`, `FILE_REQUIRED`, `UPLOAD_ERROR` | Malformed input, Zod failure, unsafe `$`/`.` keys, invalid ObjectId, or bad CSV headers |
| `401` | `UNAUTHORIZED`, `AUTH_REQUIRED`, `INVALID_TOKEN`, `SESSION_REVOKED`, `INVALID_CREDENTIALS`, `INVALID_CURRENT_PASSWORD` | Missing/expired JWT, stale `tokenVersion`, or wrong credentials |
| `403` | `FORBIDDEN`, `CSRF_TOKEN_INVALID`, `CSRF_TOKEN_MISSING`, `CSRF_ORIGIN_DENIED`, `CSRF_ORIGIN_REQUIRED`, `DEMO_RESET_FORBIDDEN` | CSRF mismatch, disallowed Origin, or production demo reset restriction |
| `404` | `NOT_FOUND`, `USER_NOT_FOUND`, `PROJECT_NOT_FOUND`, `RESOURCE_NOT_FOUND`, `IMPORT_BATCH_NOT_FOUND` | Unknown route or unowned/missing resource |
| `409` | `CONFLICT`, `DUPLICATE_KEY`, `EMAIL_ALREADY_EXISTS`, `PROJECT_NAME_EXISTS`, `PROJECT_ARCHIVED`, `PROJECT_IN_USE`, `DUPLICATE_EXTERNAL_RESOURCE_ID`, `RESOURCE_REFERENCED_BY_EXPENSES`, `IMPORT_BATCH_ALREADY_COMMITTED`, `IMPORT_BATCH_IN_PROGRESS`, `IMPORT_BATCH_FAILED`, `IMPORT_BATCH_CONFLICT` | Uniqueness collision, archived target, or strict referential deletion guard |
| `410` | `IMPORT_BATCH_EXPIRED` | Staged CSV preview batch exceeded its 30-minute TTL |
| `413` | `UPLOAD_ERROR` | CSV file upload exceeded `2 MiB` |
| `429` | `RATE_LIMIT_EXCEEDED` | Rate limiter window exceeded |
| `500` / `503` | `INTERNAL_ERROR` / `NOT_READY` | Unhandled server error or MongoDB not ready |
