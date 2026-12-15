# Project status

Updated: 2026-12-12 (Asia/Kolkata)

## Stage

Foundation / early implementation. The project has a running React/Vite UI, Express API, and MySQL connection. It is not yet a grocery POS or production-ready billing system.

## Completed baseline

- Read-only historical invoice archive; generic invoice creation was removed because it bypassed grocery POS safeguards.
- MySQL clients, invoice headers, and invoice item schema.
- Additive product catalog API/UI and first versioned migration for units, categories, products, and product-specific unit conversions. GST/HSN remain optional metadata; no tax defaults or sample products are seeded.
- Migration runner and initial product validation tests.
- API health check and read-only legacy invoice listing. Grocery invoice writes are not enabled.
- Local development setup documented in the root README.
- Browser audio recording and server-side transcription request path implemented in the current task; actual provider transcription remains unverified until an OpenAI API key is configured and the explicit provider opt-in is enabled.

## Partial / missing

- Historical invoice archive is read-only and sourced from the database. The legacy schema has no currency snapshot, so archived amounts require owner verification before financial use.
- Voice interpretation has a strict-schema, read-only proposal API and review panel with customer/product/unit selection and quantity correction. Complete reviewed proposals transfer into the unsaved POS editor; users must explicitly save a draft. No voice action confirms or creates a final invoice. Provider interpretation remains disabled unless separately opted in; end-to-end provider behavior is unverified.
- POS page and server-owned open drafts are implemented with product/unit validation, immutable line snapshots, optimistic edit versions, idempotent creation, per-user ownership, and integer-arithmetic subtotal preview. Invoice confirmation is intentionally blocked until verified GST/tax calculation and sale-linked inventory validation are implemented.
- POS drafts can be resumed, edited, or cancelled; draft persistence is separate from legacy invoices.
- Shop profile/GST registration fields and an append-only inventory movement ledger are available in Shop Settings. Verified business details and opening counts remain unset; adjustment-out is server-validated to prevent negative stock.
- Catalog and initial stock ledger exist, but stock sale/purchase integration, GST calculation, payments, PDF/receipt, durable transactional audit guarantees, and production security validation remain incomplete.
- Versioned migrations 001â€“003 were previously applied locally; migration 004 (users/sessions/audit/draft ownership) was applied locally during this task. The user table is empty; first Owner/Admin setup is still required. Unit and mocked route tests exist, while MySQL integration tests, CI, and production deployment remain outstanding.

## Current technology and runtime

- Frontend: JavaScript, React 18, Vite 6, Lucide, CSS.
- Backend: Node.js, Express 4, mysql2, Multer 2, OpenAI Node SDK.
- Database: MySQL 8, InnoDB; local schema applied to the developer's Laragon database.
- Runtime: UI at `http://localhost:5173`; API at `http://localhost:4000` while the development command remains active.
- AI key: not configured in the repository template; actual transcription requires a private server `.env` value.

## Verification and deployment

- Previously verified in local setup: `/api/health` returned database connected; Vite served HTTP 200.
- Current transcription and interpretation implementations: not verified against OpenAI; both are independently disabled by default.
- Current local API: `/api/health` returns database connected. A transcription request with provider usage disabled returns 503 before parsing/uploading audio or calling an external provider.
- Production readiness: no. First-owner bootstrap/user setup, production auth/security validation, durable audit guarantees, sale-linked stock validation, verified GST/tax rules, unblocked invoice confirmation, backups, and database-backed integration coverage remain outstanding.
- Legacy generic invoice write route/UI: removed; invoice archive GET and all historical rows are preserved.
- Auth foundation: additive migration 004 defines users, hashed opaque sessions, audit events, and nullable draft ownership; it is applied locally. The user table is empty. First-owner bootstrap requires the generated private server env secret; login and role/account management UI are implemented. Route authorization and cashier draft ownership checks are active. This is not yet production-ready security: audit writes are best-effort post-response, throttling is process-local, and deployment/security tests remain.
- Auth follow-up: signed-in users can change their password after current-password verification. The password update, revocation of other sessions, and password-change audit event are transactional; the current session remains active. Browser and DB-backed auth flow validation has not yet been run.
- Owner/Admin can reset another user's password to an owner-chosen temporary password from Users & roles. That operation transactionally updates the hash, revokes all target sessions, and writes an audit event. No email-based recovery or forced-change-on-next-login flow exists.
- Isolated demo fixture database `voice_ledger_demo` is available via `npm run db:seed:demo`. It contains four explicitly synthetic products, four non-physical opening movements, and one open demo draft; it has no users or final invoices. Demo services may run at UI/API ports 5174/4001 and target only that database. The configured `voice_ledger` remains separate and unchanged by demo seeding.
- Password change is implemented without a schema migration. Automated tests and live authenticated verification were not run for this change.
- Owner/Admin password reset is also implemented without a schema migration. Automated tests and live authenticated verification were not run for this change.

- Voice proposal-to-draft review/transfer was implemented in the client without changing the proposal API's read-only behavior or server draft contract. It has not been browser-tested; incomplete/ambiguous proposals remain blocked from transfer and can be entered manually in POS.


- Verification after voice proposal review integration: client production build passed, all 16 server tests passed, UI home returned HTTP 200, and API health returned HTTP 200. This did not exercise authenticated browser flows or an OpenAI provider call.

