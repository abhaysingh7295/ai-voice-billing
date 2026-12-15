# Project status

Updated: 2026-12-15 (Asia/Kolkata)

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
- Catalog and initial stock ledger exist, but stock sale/purchase integration, GST calculation, payments, PDF/receipt, complete durable transactional audit guarantees, and production security validation remain incomplete.
- Versioned migrations 001â€“004 are applied locally. The configured `voice_ledger` database now contains one Owner/Admin user and retains its two historical invoices; first-owner setup is no longer required there. Unit and mocked route tests exist, while broader MySQL integration tests, CI, and production deployment remain outstanding.

## Current technology and runtime

- Frontend: JavaScript, React 18, Vite 6, Lucide, CSS.
- Backend: Node.js, Express 4, mysql2, Multer 2, OpenAI Node SDK.
- Database: MySQL 8, InnoDB; local schema applied to the developer's Laragon database.
- Runtime at last check: UI at `http://127.0.0.1:5174`; API at `http://localhost:4000`.
- AI key: not configured in the repository template; actual transcription requires a private server `.env` value.

## Verification and deployment

- Previously verified in local setup: `/api/health` returned database connected; Vite served HTTP 200.
- Current transcription and interpretation implementations: not verified against OpenAI; both are independently disabled by default.
- Current local API: `/api/health` returns database connected. A transcription request with provider usage disabled returns 503 before parsing/uploading audio or calling an external provider.
- Production readiness: no. First-owner bootstrap/user setup, production auth/security validation, complete durable audit guarantees, sale-linked stock validation, verified GST/tax rules, unblocked invoice confirmation, backups, and database-backed integration coverage remain outstanding.
- Legacy generic invoice write route/UI: removed; invoice archive GET and all historical rows are preserved.
- Auth foundation: additive migration 004 defines users, hashed opaque sessions, audit events, and nullable draft ownership; it is applied locally. The configured database has one Owner/Admin; demo DB accounts are separate. First-owner bootstrap uses the private server env secret; login and role/account management UI are implemented. Route authorization and cashier draft ownership checks are active. This is not yet production-ready security: rejected auth audit failures surface as errors, throttling is process-local, and browser/database deployment validation remains.
- Auth follow-up: signed-in users can change their password after current-password verification. The password update, revocation of other sessions, and password-change audit event are transactional; the current session remains active. Browser and DB-backed auth flow validation has not yet been run.
- Owner/Admin can reset another user's password to an owner-chosen temporary password from Users & roles. That operation transactionally updates the hash, revokes all target sessions, and writes an audit event. No email-based recovery or forced-change-on-next-login flow exists.
- Isolated demo fixture database `voice_ledger_demo` is available via `npm run db:seed:demo`. Seeder-managed fixtures include four explicitly synthetic products, four non-physical opening movements, and one idempotent open demo draft; the seeder creates no users or final invoices. Existing demo data is preserved (last checked: three users and two total drafts). Demo services may run at UI/API ports 5174/4001 and target only that database. The configured `voice_ledger` remains separate and unchanged by demo seeding.
- Password change is implemented without a schema migration. Automated tests and live authenticated verification were not run for this change.
- Owner/Admin password reset is also implemented without a schema migration. Automated tests and live authenticated verification were not run for this change.

- Voice proposal-to-draft review/transfer was implemented in the client without changing the proposal API's read-only behavior or server draft contract. It has not been browser-tested; incomplete/ambiguous proposals remain blocked from transfer and can be entered manually in POS.


- Verification after voice proposal review integration: client production build passed, all 16 server tests passed, UI home returned HTTP 200, and API health returned HTTP 200. This did not exercise authenticated browser flows or an OpenAI provider call.


- 2026-12-15: Local account-setup origin allowlist now includes the active Vite origin on port 5174 alongside 5173. API restarted; auth status and MySQL health verified. No account was created.

- Demo seeder recovery (2026-12-15): restored the missing baseline SQL file. Repeated demo seeding succeeded; the configured oice_ledger still has zero products, stock movements, and POS drafts, one Owner/Admin, and its two historical invoices.


- Owner/Admin account creation, role changes, activation/deactivation, bootstrap, successful login, and logout now include their audit event in the same MySQL transaction as the account/session change. Mocked route tests cover commit ordering and rollback on audit failure; the configured database was not modified. Rejected bootstrap/login attempts await audit persistence; browser/database auth validation remains outstanding. Catalog, settings, inventory, and POS draft mutation audit rows are now inserted before their business transaction commits.

- Mocked audit failure-injection tests now verify rollback for every category/product write route in addition to bootstrap/login/logout, account creation, and a representative business route. Superseded by the expanded 32-test suite below; live browser/database authorization checks remain.

- Mocked audit failure-injection now covers all category/product mutations plus shop settings, inventory opening/adjustments, and POS draft create/edit/cancel. Superseded by the expanded 32-test suite below; session revocation and role/draft isolation now have mocked route coverage, while DB-backed browser validation remains.

- Expanded isolated auth/security tests cover rejected session behavior, password-change session revocation semantics, role restrictions, and cashier-vs-manager draft access. Rejected auth audit writes are now awaited rather than silently ignored. Current server suite: 32 passing tests; no configured database mutations were made.

- 2026-12-15: Added two isolated mocked temporary-password reset tests: success verifies target-session revocation and audit-before-commit, while injected audit failure verifies rollback. No live or demo account/session row was changed.

- 2026-12-15: Pulled repository made runnable locally with dependencies installed, Node 20.19.5 portable runtime, private `server/.env`, non-destructive baseline setup, migrations 001–004 applied, API/UI started, health/auth/UI probes successful, and no account or business data created.

- 2026-12-15: Enhanced isolated demo seeding to include a fictional shop profile, sample HSN/GST labels, 4 demo products, 4 synthetic movements, 1 open draft, and Owner/Admin/Manager/Cashier demo accounts. No live `voice_ledger` data was modified.

- 2026-12-15: Explicitly enabled `OPENAI_TRANSCRIPTION_ENABLED=true` in private `server/.env`. Provider calls remain blocked until `OPENAI_API_KEY` is configured; no transcription provider request was made.

- 2026-12-15: Added a private server-side OpenAI key for the `Grocery Voice Billing` project key and enabled transcription. Boolean configuration verification passed; no provider audio request was made.

- 2026-12-15: Fixed voice proposal accessibility for Cashier users on POS Billing; transcription now automatically triggers interpretation. Demo catalog names normalize for matching. Verified by 35 passing server tests and a successful client build; live microphone/provider flow remains unverified.

- 2026-12-15: Live voice test reached browser recording and provider execution. API credentials and model access were verified, but transcription returned `429 credit_balance_exhausted`; provider calls now return a clear quota message. Manual POS remains available.
