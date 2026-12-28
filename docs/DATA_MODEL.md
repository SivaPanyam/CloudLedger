# CloudLedger Data Model

CloudLedger persists **8 Mongoose 9 collections** in MongoDB (`strict: true`, `versionKey: false`, `timestamps: true`). Every tenant-owned record scopes queries and indexes by `ownerId`.

---

## Entity Relationship Overview

```text
User (1) ──< Project (N) ──< CloudResource (N)
  │            │                  │
  │            ├──< Expense (N) >─┘ (optional resourceId)
  │            │
  │            └──< Budget (N) ──< Alert (N)
  │
  ├──< ImportBatch (N) ──< Expense (N, via importBatchId)
  └──< ActivityLog (N)
```

---

## Collections

### 1. `users` (`UserModel`)
| Key Fields | Type / Constraints | Notes |
|---|---|---|
| `name` | `String` (`1..100`, trimmed) | User display name |
| `email` | `String` (`unique`, lowercase, trimmed, max `255`) | Primary login identifier |
| `passwordHash` | `String` (`select: false`) | `bcryptjs` hash (never returned by default queries) |
| `role` | `'user'` | Default `'user'` |
| `currency` | `'INR'` | Locked to `'INR'` |
| `timezone` | `String` | Default `'Asia/Kolkata'` |
| `tokenVersion` | `Number` (`min: 0`, default `0`) | Incremented on password change to revoke older JWTs |
| `lastLoginAt` | `Date \| null` | Updated on registration/login |

- **Indexes**: `{ email: 1 }` (`unique`).

### 2. `projects` (`ProjectModel`)
| Key Fields | Type / Constraints | Notes |
|---|---|---|
| `ownerId` | `ObjectId` -> `User` | Workspace tenant owner |
| `name` | `String` (`1..100`, trimmed) | Display name |
| `normalizedName` | `String` (lowercase, trimmed) | Auto-populated in `pre('validate')` |
| `description` | `String` (max `500`) | Optional notes |
| `status` | `'active' \| 'archived'` | Default `'active'` |
| `currency` | `'INR'` | Locked to `'INR'` |
| `archivedAt` | `Date \| null` | Timestamp when archived |

- **Indexes**:
  - `{ ownerId: 1, normalizedName: 1 }` (`unique`)
  - `{ ownerId: 1, status: 1, createdAt: -1 }`
- **Deletion Policy**: Hard delete blocked (`409 PROJECT_IN_USE`) if referenced by any `CloudResource`, `Expense`, or `Budget`.

### 3. `cloudresources` (`CloudResourceModel`)
| Key Fields | Type / Constraints | Notes |
|---|---|---|
| `ownerId` | `ObjectId` -> `User` | Tenant owner |
| `projectId` | `ObjectId` -> `Project` | Assigned active project |
| `name` | `String` (`1..120`) | Resource identifier |
| `resourceType` | `String` (lowercase, `1..64`) | e.g., `ec2`, `rds`, `aks`, `gke` |
| `provider` | `'aws' \| 'azure' \| 'gcp' \| 'other'` | Cloud provider |
| `region` | `String` (`1..64`) | Cloud region |
| `externalResourceId` | `String \| null` (max `128`) | Normalized empty string -> `null` |
| `status` | `'running' \| 'stopped' \| 'idle' \| 'terminated'` | Default `'running'` |
| `estimatedMonthlyCostMinor` | `Number` (safe int `>= 0`) | Estimated capacity cost in paise |
| `utilizationPercentage` | `Number \| null` (`0..100`) | Optional telemetry input |
| `utilizationMeasuredAt` | `Date \| null` | Checked for 14-day freshness |
| `tags` | `String[]` (max 10 tags) | Trimmed tags |
| `terminatedAt` | `Date \| null` | Set when transitioned to `'terminated'` |

- **Indexes**:
  - `{ ownerId: 1, status: 1, projectId: 1 }`
  - `{ ownerId: 1, provider: 1, status: 1 }`
  - `{ ownerId: 1, projectId: 1, createdAt: -1 }`
  - `{ ownerId: 1, externalResourceId: 1 }` (`unique`, partial `{ externalResourceId: { $type: 'string' } }`)
- **Deletion Policy**: Hard delete and `projectId` reassignment blocked (`409 RESOURCE_REFERENCED_BY_EXPENSES`) while any `Expense` references `resourceId`.

### 4. `expenses` (`ExpenseModel`)
| Key Fields | Type / Constraints | Notes |
|---|---|---|
| `ownerId` | `ObjectId` -> `User` | Tenant owner |
| `projectId` | `ObjectId` -> `Project` | Target project |
| `resourceId` | `ObjectId \| null` -> `CloudResource` | Optional linked resource |
| `provider` | `'aws' \| 'azure' \| 'gcp' \| 'other'` | Cloud provider |
| `category` | `String` (lowercase, `1..64`) | Cost category |
| `description` | `String` (`1..500`) | Charge description |
| `amountMinor` | `Number` (safe int `>= 1`) | Actual expenditure in paise |
| `currency` | `'INR'` | Locked to `'INR'` |
| `incurredAt` | `Date` | UTC instant corresponding to IST date |
| `billingMonth` | `String` (`/^\d{4}-(0[1-9]|1[0-2])$/`) | IST `YYYY-MM` key |
| `source` | `'manual' \| 'csv' \| 'demo'` | Provenance |
| `importBatchId` | `ObjectId \| null` -> `ImportBatch` | Set for CSV-imported rows |
| `dedupHash` | `String \| null` | SHA-256 fingerprint for CSV dedup |

- **Indexes**:
  - `{ ownerId: 1, billingMonth: 1, incurredAt: -1 }`
  - `{ ownerId: 1, projectId: 1, billingMonth: 1 }`
  - `{ ownerId: 1, billingMonth: 1, provider: 1 }`
  - `{ ownerId: 1, billingMonth: 1, category: 1 }`
  - `{ ownerId: 1, dedupHash: 1 }`
  - `{ ownerId: 1, resourceId: 1 }` (partial `{ resourceId: { $type: 'objectId' } }`)
  - `{ ownerId: 1, importBatchId: 1 }` (partial `{ importBatchId: { $type: 'objectId' } }`)

### 5. `budgets` (`BudgetModel`)
| Key Fields | Type / Constraints | Notes |
|---|---|---|
| `ownerId` | `ObjectId` -> `User` | Tenant owner |
| `projectId` | `ObjectId \| null` -> `Project` | `null` = all projects |
| `provider` | `CloudProvider \| null` | `null` = all providers |
| `month` | `String` (`YYYY-MM`) | IST reporting month |
| `name` | `String` (`1..120`) | Budget display label |
| `monthlyLimitMinor` | `Number` (safe int `>= 1`) | Cap in paise |
| `thresholdPercentages` | `Number[]` (default `[80, 90, 100]`) | Alert thresholds |
| `active` | `Boolean` (default `true`) | `false` when deactivated/archived |
| `archivedAt` | `Date \| null` | Deactivation timestamp |

- **Indexes**:
  - `{ ownerId: 1, projectId: 1, provider: 1, month: 1 }` (`unique`, partial `{ active: true }`)
  - `{ ownerId: 1, month: 1, active: 1 }`

### 6. `alerts` (`AlertModel`)
| Key Fields | Type / Constraints | Notes |
|---|---|---|
| `ownerId` | `ObjectId` -> `User` | Tenant owner |
| `budgetId` | `ObjectId` -> `Budget` | Parent budget |
| `month` | `String` (`YYYY-MM`) | Billing month |
| `threshold` | `80 \| 90 \| 100` | Triggered percentage |
| `severity` | `'warning' \| 'high' \| 'critical'` | Mapped from threshold |
| `status` | `'open' \| 'acknowledged' \| 'resolved'` | Stateful lifecycle |
| `read` | `Boolean` | Unread badge state |
| `monthlyLimitMinor` | `Number` | Snapshot of budget cap |
| `actualSpendAtTriggerMinor` | `Number` | Spend at initial trigger |
| `actualSpendLatestMinor` | `Number` | Latest evaluated spend |
| `resolvedReason` | `'spend_dropped' \| 'budget_increased' \| 'budget_archived' \| null` | Resolution cause |
| `reopenedCount` | `Number` (`min: 0`) | Times reopened from `resolved` |

- **Indexes**:
  - `{ budgetId: 1, month: 1, threshold: 1 }` (`unique`)
  - `{ ownerId: 1, status: 1, month: 1, triggeredAt: -1 }`

### 7. `activitylogs` (`ActivityLogModel`)
| Key Fields | Type / Constraints | Notes |
|---|---|---|
| `ownerId` | `ObjectId` -> `User` | Tenant owner |
| `action` | `String` (max `80`) | e.g., `auth.register`, `expense.csv_imported`, `project.archived` |
| `entityType` | `String` (max `64`) | `user`, `project`, `resource`, `expense`, `budget`, `alert`, `import_batch` |
| `entityId` | `String \| null` | Target document ID |
| `description` | `String` (max `500`) | Human-readable audit summary |
| `metadata` | `Mixed` | Contextual audit metadata |

- **Indexes**:
  - `{ ownerId: 1, createdAt: -1 }`
  - `{ ownerId: 1, entityType: 1, createdAt: -1 }`

### 8. `importbatches` (`ImportBatchModel`)
| Key Fields | Type / Constraints | Notes |
|---|---|---|
| `ownerId` | `ObjectId` -> `User` | Tenant owner |
| `filename` | `String` (max `255`) | Uploaded CSV filename |
| `status` | `'pending' \| 'committing' \| 'committed' \| 'failed'` | Atomic state machine |
| `fileSha256` | `String` | SHA-256 digest of CSV buffer |
| `totalRows` / `validRows` / `duplicateRows` / `errorRows` | `Number` (`min: 0`) | Validation counts |
| `stagedRows` / `errors` | `Mixed[]` | Staged rows & capped validation errors |
| `insertedCount` | `Number` | Committed row count |
| `failureReason` | `String \| null` | Compensating rollback error note |
| `expiresAt` | `Date` | MongoDB TTL (`30 min` pending, `24 hr` committed) |

- **Indexes**:
  - `{ expiresAt: 1 }` (`expireAfterSeconds: 0` TTL index)
  - `{ ownerId: 1, createdAt: -1 }`
