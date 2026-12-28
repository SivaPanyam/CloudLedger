# Known Limitations & V1 Scope Boundaries

1. **Manual Cloud Inventory & Billing Input (No Live Cloud API Sync)**
   - CloudLedger V1 does not poll AWS Cost Explorer, Azure Cost Management, or GCP Cloud Billing APIs. Resources and expenses are entered manually or imported via CSV (`POST /api/v1/expenses/import/preview` + `/commit`).

2. **INR-Only Currency in V1**
   - All models (`User`, `Project`, `CloudResource`, `Expense`, `Budget`, `Alert`, `ActivityLog`, `ImportBatch`) lock `currency` to `'INR'` and store integer paise. Multi-currency FX conversion is out of scope for V1.

3. **Linear Run-Rate Forecast (Not Machine Learning)**
   - Month-end projections (`calculateMonthEndForecast`) use a deterministic linear MTD run-rate (`mtdActualMinor * daysInMonth / elapsedDays`). It does not model weekday/weekend seasonality or usage spikes.

4. **Standalone MongoDB Compensating Rollback**
   - When connected to a standalone `mongod` without replica-set transactions, CSV batch commit uses atomic `ImportBatch` state claiming plus compensating `deleteMany` cleanup on failure rather than snapshot isolation. Production deployments should use a MongoDB replica set (e.g., MongoDB Atlas).

5. **Code0 Human IDE Session Pending**
   - The 5 Code0 VS Code extension interaction logs in `docs/AI_DEVELOPMENT_LOG.md` are marked `[PENDING HUMAN CODE0 SESSION]` until completed manually by the developer in VS Code.

6. **Manual Browser Screenshots & Live Cloud Deployment Pending**
   - `screenshots/README.md` contains the capture checklist; real browser screenshots and optional live cloud hosting remain pending manual execution.
