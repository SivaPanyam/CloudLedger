# CloudLedger Security Architecture

## 1. Password Policy & Bcrypt 72-Byte Guard
- Passwords are hashed with `bcryptjs` at **12 salt rounds** (`BCRYPT_ROUNDS = 12`).
- `bcryptjs` silently truncates inputs beyond 72 UTF-8 bytes. To prevent false-confidence truncation (especially with multi-byte Unicode/emoji characters), Zod schemas in `server/src/schemas/auth.schema.ts` and `client/src/pages/RegisterPage.tsx` enforce `Buffer.byteLength(password, 'utf8') <= 72` (and `TextEncoder().encode(val).length <= 72` in the browser).
- Login executes a precomputed dummy `bcrypt.compare` when an email is not found so timing stays comparable, and always returns a generic `401 INVALID_CREDENTIALS`.

## 2. HS256 HttpOnly JWT Cookies & Session Revocation
- Authentication tokens are signed exclusively with `HS256` (`jwt.sign` / `jwt.verify(..., { algorithms: ['HS256'] })`) and stored in an `HttpOnly`, `SameSite=Lax` cookie (`cl_auth`, `Secure` enabled in `NODE_ENV=production`, `maxAge: 7 days`). Tokens are never placed in `localStorage`.
- `requireAuth` validates the JWT `sub` ObjectId, fetches the user from MongoDB, and verifies `user.tokenVersion === decoded.tokenVersion`.
- Changing a password (`POST /auth/change-password` or `PATCH /auth/password`) atomically increments `tokenVersion`, immediately invalidating all prior sessions across devices.

## 3. Double-Submit CSRF & Same-Origin Fallback Assumptions
- **Double-submit cookie**: `issueCsrfCookie` sets a readable `cl_csrf` cookie (`httpOnly: false`, `sameSite: 'lax'`, `secure: NODE_ENV === 'production'`). Mutating requests (`POST`, `PATCH`, `DELETE`) send the value back in `X-CSRF-Token`, verified via constant-time `crypto.timingSafeEqual`.
- **Same-origin fallback (`verifyCsrf` / `verifyAuthOrigin`)**: If `X-CSRF-Token` is absent on a mutating request, `verifyCsrf` verifies that `Origin` (or `Referer`) matches `env.ALLOWED_ORIGINS` or the request's own `${req.protocol}://${host}`. On `POST /register` and `POST /login`, `verifyAuthOrigin` blocks disallowed origins and rejects missing `Origin`/`Referer` headers in `NODE_ENV=production` (`403 CSRF_ORIGIN_REQUIRED`).
- **Operational Assumption**: In production, `TRUST_PROXY` must be configured accurately if behind a TLS-terminating reverse proxy so `req.protocol` and `req.ip` reflect the external origin, and `ALLOWED_ORIGINS` must list only trusted exact origins.

## 4. Transport, Headers, CORS & Rate Limiting
- **Helmet**: Applied globally (`app.use(helmet())`), and `x-powered-by` is explicitly disabled.
- **CORS**: Allows only configured origins in `env.ALLOWED_ORIGINS` with `credentials: true` (disallows cross-origin credentials from arbitrary origins).
- **Body Size Caps**: `express.json({ limit: '1mb' })` and `express.urlencoded({ extended: false, limit: '1mb' })`.
- **Rate Limiting (`express-rate-limit`)**: 15-minute sliding window (`skip` when `NODE_ENV === 'test'`):
  - `globalLimiter`: `300` requests / 15 min on `/api`
  - `authLimiter`: `30` requests / 15 min on `/api/v1/auth/register` and `/login`
  - `importLimiter`: `20` requests / 15 min on `/api/v1/expenses/import/preview` and `/commit`

## 5. NoSQL Injection & ReDoS Defenses
- **`sanitizeBody` middleware**: Recursively inspects incoming JSON bodies (depth up to 32) and rejects any key starting with `$`, containing `.`, or matching `__proto__` / `constructor` with `400 INVALID_BODY_KEY`.
- **Mongoose `strict: true` & Zod**: Every schema strips/rejects unknown fields via Zod validation and Mongoose strict schemas.
- **ReDoS Prevention (`escapeRegex`)**: Search filters escape regex metacharacters (`[.*+?^${}()|[\]\\]`) before constructing MongoDB `RegExp` queries.

## 6. CSV Security Controls
- **Upload Limits**: Multer memory storage caps uploads at `1` file and `MAX_CSV_BYTES = 2 MiB`; `parseExpenseCsv` caps data rows at `MAX_CSV_ROWS = 5000` and enforces exact expected headers (`date,provider,project,category,description,amount,currency`).
- **Formula Neutralization (`sanitizeCsvCell`)**: Both CSV template and CSV expense exports prefix any cell matching `/^[ \t\r]*[=+\-@\t\r]/` with a leading single quote (`'`) and apply RFC-4180 double-quoting, preventing spreadsheet formula execution (`=CMD(...)`, `+`, `-`, `@`) in Excel / Google Sheets.
- **Download Headers**: Export responses include `X-Content-Type-Options: nosniff` and `Content-Disposition: attachment`.

## 7. Secret Redaction & Tenant Isolation
- **Pino Log Redaction (`server/src/config/logger.ts`)**: Automatically censors `req.headers.authorization`, `req.headers.cookie`, `res.headers["set-cookie"]`, `*.password`, `*.passwordHash`, and `*.token` with `[REDACTED]`.
- **Production Error Masking**: `errorHandler` hides raw internal `Error.message` details behind `'Internal server error'` when `NODE_ENV === 'production'`.
- **Tenant Isolation**: Every service query and mutation filters strictly by `{ ownerId: req.user!.id }` (verified by `server/tests/integration/isolation.test.ts`).
