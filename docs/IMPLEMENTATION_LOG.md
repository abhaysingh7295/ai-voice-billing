# Implementation log

Append new entries; do not remove previous history.

## 2026-12-11 — Initial invoice workspace foundation

- Built the original React/Vite invoice dashboard, Express API, MySQL schema, and local setup guide.
- Added manual invoice creation/listing and browser-native speech dictation prototype.
- Installed dependencies, applied `server/sql/schema.sql` to the local MySQL instance, started both dev servers, and verified API health and frontend HTTP 200.
- This was a generic invoice starter, not completion of the grocery-shop system in the master specification.

## 2026-12-11 — Project audit and recorded-audio transcription path

- Read `Codex_Master_Prompt_Grocery_AI_System.md`. The user-referenced `CODEX_MASTER_PROMPT.md` name was not present; this differently named document is the existing authoritative prompt. No `AGENTS.md` or listed `docs/` memory files existed, so durable project instructions and memory notes were created.
- Replaced browser-only speech recognition with bounded browser `MediaRecorder` audio capture, upload status, transcript preview, and manual-entry fallback.
- Added `POST /api/voice/transcribe`, in-memory multipart upload with a size cap, allowed audio MIME types, configurable OpenAI transcription model/key, and disabled/unconfigured/empty-audio handling. Provider use requires `OPENAI_TRANSCRIPTION_ENABLED=true`; audio is not written to disk and transcription does not save an invoice.
- Updated server environment example, the invoice UI stylesheet for transcript/loading feedback, and project documentation.
- Database changes: none. Existing schema/data were preserved.
- Verification: server dependency installation and offline lockfile reconciliation reported 0 vulnerabilities; Vite production build passed; changed files show no editor diagnostics. After restarting the dev servers with transcription explicitly disabled, `/api/health` returned database connected and the transcription endpoint returned 503 without making a provider request. The dashboard rendered in the local browser snapshot. An earlier dummy-audio probe encountered a network-denied provider attempt under inherited environment configuration; no successful provider response occurred. An explicit opt-in gate was added immediately; no further provider requests were made. No automated tests were added or run.
- Remaining: structured grocery command interpretation, product/customer/unit matching, server-side draft state, human-reviewed POS confirmation, and actual API-key-backed transcription verification.

## 2026-12-12 — Initial product catalog and migration

- Added additive migration `001_product_catalog.sql` for units, categories, products, and product-specific alternate-unit conversions, plus a migration ledger/runner. No invoice tables or existing rows were altered; common unit definitions are the only seeded records. GST/HSN fields are optional and no tax rate is assumed.
- Added parameterized catalog CRUD/search/status endpoints, server-side validation for decimal amounts and conversions, and UI for searching, adding/editing products/categories, and deactivating records.
- Kept MySQL DECIMAL values as strings at the database layer to avoid precision loss; existing invoice API serializes its total explicitly.
- Updated setup, API, schema, status, and next-task documentation.
- Verification performed: `npm test` passed (5 tests); `npm run build` passed; `npm run db:migrate` applied `001_product_catalog.sql` successfully to the configured local DB. No OpenAI transcription request or invoice creation was performed.
- Remaining: the app is still not production-ready. Server-owned POS drafts and explicit confirmation, inventory, verified GST computation, auth/roles/audit, and broader integration/security tests are not implemented.

## 2026-12-12 — Voice command interpretation proposal

- Added `POST /api/voice/interpret` with strict structured output, server-side validation, Hindi/English/Hinglish extraction instructions, catalog/customer read-only matching, null handling, and clarification generation.
- Added a separate `OPENAI_INTERPRETATION_ENABLED=false` opt-in and configurable `gpt-4o-mini` default model; no provider calls were made. The UI offers interpretation after transcription and displays proposed items, matches/candidates, and clarifications with an explicit NOT SAVED label. The endpoint performs no writes.
- Updated API, architecture, known-issues, status, next-tasks, and setup documentation. No database changes.
- Verification: `npm test` passed (9 tests); `npm run build` passed; editor diagnostics reported no errors. Tests cover proposal validation, alternate-unit/catalog matching, and that disabled interpretation makes no provider request. No live OpenAI, browser, or invoice flow was exercised.
- Remaining: selectable/editable POS cart, customer/item clarification flow, server-owned drafts, explicit transactional invoice confirmation, inventory/GST/permissions, and provider-backed Hindi/Hinglish end-to-end validation.

## 2026-12-12 — Server-owned POS drafts and preview

- Added migration `002_invoice_drafts.sql` with draft headers, idempotency request hashes, optimistic versions, customer and invoice references, and product/unit/price/HSN/GST line snapshots. No existing invoice rows/tables were modified.
- Added server-owned draft create/list/read/update/cancel endpoints. Product/unit/quantity are revalidated server-side, subtotal arithmetic uses integer cents and fixed-scale quantity/conversion BigInts, duplicate creation is idempotent, and stale edits are rejected by version.
- Added POS Billing screen for catalog search, line quantities/units, optional customer name, save/edit/resume/cancel, and server subtotal preview. Preview explicitly withholds tax and final total.
- Added explicit confirmation endpoint and UI state, but confirmation is safely blocked with HTTP 409 and no writes because stock ledger, verified shop GST settings/state, and authenticated user ownership do not exist yet. This task is partially complete; the app cannot issue real grocery bills.
- Verification: `npm test` passed (13 tests); `npm run build` passed; editor diagnostics reported no errors; `npm run db:migrate` applied migration 002 successfully and a repeat run was a no-op. No invoice was created and no data was reset.
- Remaining: implement the verified shop tax/settings and inventory modules, authentication/ownership and transactional confirmation; then exercise the real database and browser workflows.

## 2026-12-12 — Shop profile and inventory movement ledger

- Added additive migration `003_shop_settings_inventory.sql` with one nullable shop/GST profile row and an append-only inventory movement table storing entered quantity/unit, product conversion snapshot, base-unit quantity, reason, request hash, and idempotency key. No shop facts, GST rates, products, or opening quantities were fabricated.
- Added settings endpoints/UI for shop/legal name, address, state/code, PIN, GSTIN and regular/composition registration type. Validation checks basic shape and state-prefix agreement only; it does not certify GST registration or define tax policy.
- Added inventory endpoints/UI for on-hand balance, movement history, single opening count, and reasoned stock corrections. Product row locking serializes movements, idempotency prevents retry duplication, and outgoing corrections cannot make on-hand stock negative. No movement update/delete endpoints exist.
- Connected draft readiness blockers to the shop profile and product HSN/GST metadata. Invoice tax calculation/snapshots, sale-linked inventory deduction, and confirmation remain unavailable; the app still cannot issue a real grocery bill.
- Verification: migration 003 applied successfully; `/api/settings/shop` returned blank/null configuration (`configured:false`), `/api/inventory` returned `[]` (no product/stock data seeded); `npm test` passed (16 tests); `npm run build` passed; editor diagnostics found no errors. Browser showed the settings and empty-ledger states. No real business details or stock quantities were saved.
- Remaining: owner/CA enters verified shop details and physical opening counts, then implement auth/ownership and transactionally integrate validated GST and stock with invoice confirmation.

## 2026-12-12 — Remove nonconforming generic billing path

- Request: review existing application code against the grocery AI system specification and remove the generic/nonconforming implementation without rebuilding finished modules.
- Removed generic sample invoices, fabricated dashboard figures, hard-coded date/status counts, generic service-invoice creation UI, and its browser-only fake-save behavior. Replaced the landing screen with a database-backed, read-only legacy invoice archive, honest loading/error/empty states, and an explicit INR label (legacy currency remains unverified).
- Removed `POST /api/invoices`, which inserted generic client/invoice/item rows without POS safeguards. Kept `GET /api/invoices`; no schema, migrations, or existing data were deleted or altered.
- Preserved Products, POS drafts, Shop Settings, inventory ledger, transcription, and voice interpretation proposal modules. Voice proposals remain review-only and are not saved or confirmed.
- Updated API, architecture, status, known-issue, and next-task documentation. No database changes.
- Verification: `npm.cmd test` passed (16 tests); `npm.cmd run build` passed; a live `POST /api/invoices` probe returned Express 404 `Cannot POST /api/invoices` (no write attempted); shared browser showed two existing historical invoices and the read-only archive. HMR logged one stale-module 404 during replacement; a subsequent browser snapshot loaded the updated UI. No migration, invoice mutation, or provider call was performed. `git status` is unavailable because this workspace has no `.git` directory.


## 2026-12-12 ? Authentication, roles, draft ownership, and security groundwork

- Implemented `server/src/auth.js`: scrypt password hashing, one-time first-owner bootstrap gated by private `AUTH_BOOTSTRAP_TOKEN`, eight-hour opaque database-backed sessions, HttpOnly/SameSite cookies, login throttling, logout/session revocation, account create/activate/deactivate/role APIs, last-active-owner protection, exact-Origin checks, security headers, route role policy, and audit event recording.
- Added additive migration `004_auth_sessions_audit.sql` for users, sessions, audit events, and nullable invoice-draft creator/updater FKs. Existing drafts remain unowned and existing invoice/catalog/inventory data was preserved. Migration 004 applied successfully; database inspection confirmed migrations 001?004 and zero user rows/zero newly-owned drafts.
- Added login/first-owner UI and Owner/Admin Users & roles screen. Cashiers land in POS, cannot access historical invoices, inventory, shop settings, purchase costs, or other users' drafts. Owner/Admin and Manager can access legacy unowned drafts; new drafts record creator/updater.
- Generated and stored a 256-bit bootstrap token in ignored `server/.env`; no pre-existing database or OpenAI credentials were read into output or changed. No user account was created because owner name, email, and password were not supplied.
- Updated API/setup/status/schema/architecture/known-issue/next-task documentation. Invoice confirmation remains blocked pending verified GST/tax and sale-linked stock logic.
- Verification: `node --check` passed for edited server modules; `npm.cmd run build` passed; live `/api/health` returned database connected, `/api/auth/status` returned setup required/available, and `/api/auth/me` returned 401 without a session as expected. Migration ledger and ownership row-count inspection succeeded. Automated tests were not run.
- Remaining: owner completes first-account form; run authentication/draft-isolation database tests; implement password change/reset; make audit logging transactional/durable; complete production security review.

## 2026-12-12 — Isolated demo data for testing

- Added `server/src/seedDemo.js` and `npm run db:seed:demo` to create/reuse the dedicated `voice_ledger_demo` database, apply versioned migrations, and idempotently add clearly marked synthetic catalog, stock, shop-label, and open-draft fixtures. It does not target the configured live database name.
- Added optional Vite API proxy target configuration and README instructions to run the demo UI/API separately on ports 5174/4001. Demo origin allowlisting must include the UI origins.
- No GSTIN, HSN/GST classification, verified shop facts, user credentials, or final invoice are fabricated. Demo stock is explicitly not a verified physical count.
- Verification: seeder ran successfully twice (repeat run idempotent); `node --check server/src/seedDemo.js` passed; demo API health reported DB connected; demo UI served HTTP 200; client production build passed. Row-count inspection confirmed four demo products, four demo movements, one draft, zero users/invoices in demo DB, while configured `voice_ledger` still had zero products/movements/drafts/users and retained its two historical invoices. No automated test suite was run.

## 2026-12-12 — Self-service password change

- Continued prioritized task 2 because task 1 requires verified owner/CA business and physical-stock data that was not supplied; no business facts were invented.
- Added authenticated `POST /api/auth/password` and a My Account screen. The route verifies the current password, enforces the existing 12–200 character policy, transactionally updates the scrypt hash, revokes other active sessions while preserving the current one, and inserts a durable password-change audit row in the same transaction.
- Updated API documentation, architecture decision, project status, known issues, and next tasks. No schema migration or account/data mutation was performed.
- Checks: none run for this code change; automated tests and browser/database auth validation remain outstanding. Workspace has no `.git` directory, so git status/recent commits could not be inspected.

## 2026-12-12 — Owner/Admin password reset

- Continued prioritized task 2; verified shop/GST/stock data is still unavailable, so task 1 remains blocked without fabricated facts.
- Added Owner/Admin-only `PUT /api/auth/users/:id/password` and a reset-password dialog in Users & roles. Admin can set another account's temporary password; the handler rejects self-reset in favor of the current-password flow, validates 12–200 characters, updates the hash, revokes all target sessions, and records actor/target audit information in the same MySQL transaction.
- Documented that password delivery must be through a separate secure channel; no email workflow or forced-change schema was invented. Updated API, status, known issues, architecture decision, and next tasks.
- No schema migration or user/account data mutation was performed. Checks: none run for this code change; auth/database/browser validation remains outstanding. Workspace has no `.git` directory, so git status/recent commits could not be inspected.

## 2026-12-12 — Reviewed voice proposal to POS draft flow

- Implemented task 5's review-to-editor flow. Voice proposal users may select among returned product/customer candidates, correct quantities and select valid product units. Only a grocery proposal with resolved items/customer can be transferred to POS.
- Enriched read-only interpretation matches with each candidate's configured units. The POS fetches current product details, rejects stale/inactive products or invalid units, loads an unsaved editable draft, and passes an exact matched customer id when selected. The user must click Save draft; no voice endpoint persists a draft or confirms an invoice.
- Updated API/status/known-issues/next-task documentation. No database schema changes, demo/live data writes, invoice creation, or provider calls were made.
- Validation is pending. No tests or build were run in this entry; use the project's standalone validation workflow after browser-flow coverage choice. The workspace has no `.git` directory, so git status/recent commits could not be inspected.

## 2026-12-12 — Validation for voice proposal transfer

- Updated the voice catalog test fixture/assertions for the newly returned candidate unit lists.
- Standalone validation: production build passed; all 16 server tests passed; frontend HTTP probe returned 200; API health probe returned 200. The runtime plan reports test-count parsing as unknown, so `npm.cmd test` was run directly and reported 16 passed, 0 failed.
- No authenticated browser flow or provider call was made. GST/inventory confirmation, payments, and receipts remain blocked on verified owner/CA configuration and safe invoice-confirmation foundations.

## 2026-12-15 — Fix local registration origin rejection

- Diagnosed registration failure: the active UI was served at `127.0.0.1:5174`, while the API's default allowlist only included UI origins at port 5173. Confirmed the 5174 origin returned 403 before the change.
- Added `AUTH_ALLOWED_ORIGINS` to the private `server/.env` with the local 5173 and 5174 localhost/loopback origins, restarted the API, and documented matching-origin setup in README. No credentials or token values were printed or changed.
- Verification: `http://127.0.0.1:5174/api/auth/status` returned 200 with setup required/available; the UI returned 200; `/api/health` reported database connected. No user was created and no database row was changed.

## 2026-12-15 — Restore missing baseline schema for demo seeder

- Diagnosed `ENOENT`: `server/src/seedDemo.js` reads `server/sql/schema.sql`, referenced by setup docs but missing from the workspace. Added the expected non-destructive legacy baseline schema (`clients`, `invoices`, `invoice_items`) using `CREATE TABLE IF NOT EXISTS`; no existing rows are replaced.
- Reran `npm.cmd run db:seed:demo` successfully twice, then a further time to confirm repeat execution. Seeder uses only `voice_ledger_demo`. Aggregate row-count inspection showed demo: 4 products, 4 movements, 2 total drafts, 3 existing users, 0 final invoices; configured `voice_ledger`: 0 products/movements/drafts, 1 Owner/Admin, 2 historical invoices. Existing users/drafts were preserved; the seed command itself does not create accounts or final invoices.
- Updated project status, README, and database-state notes. No destructive operation or live-database mutation was issued.

## 2026-12-15 — Restore API for frontend sign-in

- Diagnosed `Unexpected end of JSON input`: the Vite UI on 5174 was running while the Express API on 4000 was stopped, leaving the proxied auth response empty. Started the API as the persistent `Start Grocery Billing API` VS Code task; no credentials or account rows were changed.
- Verified through the UI proxy that `/api/auth/status` returns 200 with `setupRequired:false` and `setupAvailable:true`, and `/api/health` reports MySQL connected. A configured Owner/Admin already exists, so the app now presents sign-in rather than first-owner registration.


## 2026-12-15 ? Make user administration audit writes atomic

- Continued auth/security task 2. Account creation, role changes, and account activation/deactivation now insert their audit event on the same MySQL transaction/connection as the user mutation. If audit persistence fails, the mutation rolls back. Existing transactional password-change and password-reset flows remain unchanged.
- Added mocked HTTP route tests proving account creation commits only after a successful audit insert and rolls back on audit failure; tests use a fake pool and do not connect to or modify either configured database.
- Updated API documentation, project status, known issues, and next tasks. No schema migration or live/demo account mutation was performed.
- Verification: `npm.cmd test` in `server/` passed all 18 tests (0 failures). Browser and database-backed auth flows were not exercised; bootstrap/login/logout and other general mutation audit paths remain for follow-up.


## 2026-12-15 ? Make successful auth session writes atomic with audit

- Continued auth/security task 2. First-owner bootstrap now inserts the owner, session, and audit row in one transaction while retaining the named bootstrap lock. Successful login now creates the session and audit row transactionally; logout revocation and its audit row also share a transaction. Cookies are set/cleared only after the transaction succeeds.
- Expanded fake-pool HTTP tests for bootstrap success and audit-failure rollback, login commit ordering, and logout rollback when audit insertion fails. No configured database, account, or session was touched. Rejected bootstrap/login attempt events and general post-response business audit writes are still best-effort.
- Updated API documentation, project status, known issues, and next tasks.
- Verification: `npm.cmd test` in `server/` passed all 22 tests (0 failures). Live browser/database auth validation was not performed.


## 2026-12-15 ? Make business mutation audit records transactional

- Continued auth/security task 2. Added a shared mutation-audit insert helper and moved audit insertion inside the write transactions for category/product create, update, and activation; shop profile updates; inventory movements; and POS draft create, edit, and cancel. Removed the post-response audit middleware to avoid best-effort/duplicate writes. Voice interpretation remains read-only and does not create audit rows for nonexistent writes.
- Added a mocked route test proving a category write rolls back when its audit insert fails; updated the inventory fixture for the new audit statement. No database schema or configured database data changed.
- Updated API docs, project status, known issues, and next tasks. Rejected bootstrap/login audit events remain best-effort; broad failure injection and live DB/browser validation remain.
- Verification: `npm.cmd test` in `server/` passed all 23 tests (0 failures).


## 2026-12-15 ? Expand product audit failure coverage

- Continued automated audit test task 6, focusing on the product/category routes in `server/src/products.js`. Expanded the fake-pool route test to exercise category create/update and product create/update/activation; each verifies that an audit insert failure prevents commit and rolls back the transaction.
- Updated project status and next-task tracking. No application code or database data changed in this subtask.
- Verification: `npm.cmd test` in `server/` passed all 23 tests (0 failures). Settings, inventory, and draft audit failure injection remain to broaden.


## 2026-12-15 ? Cover settings, inventory, and draft audit rollback

- Continued test task 6. Added fake-database HTTP tests that force audit insert failures for shop profile updates, inventory opening and adjustment movements, and POS draft creation, editing, and cancellation. Each verifies the write transaction rolls back rather than committing.
- Updated project status and next tasks. The tests do not connect to either configured database or create real invoices.
- Verification: `npm.cmd test` in `server/` passed all 26 tests (0 failures). Session revocation, role/draft isolation, and live browser/database validation remain.


## 2026-12-15 ? Complete mocked auth/session isolation coverage

- Added HTTP tests for expired/revoked session rejection, password-change revocation of other sessions while preserving the current token, cashier API restrictions, and cashier-versus-manager draft ownership.
- Rejected bootstrap/login audit inserts are now awaited; audit storage failures are surfaced as server errors rather than silently ignored. Added tests for successful rejected-attempt audit inserts and visible persistence failure.
- Updated next tasks, project status, known issues, API/schema docs, and architecture decisions. No live/demo database was modified. Browser/database-backed validation still requires an owner test account/session; no password or owner credentials were available in this task context.
- Verification: `npm.cmd test` in `server/` passed all 32 tests (0 failures). The standalone runtime-validation skill's replay tool was unavailable in this environment, so no eval plan was run.

## 2026-12-15 — Temporary-password reset isolation coverage

- Request: continue from the last completed task and expand mocked auth/security coverage without modifying live or demo credentials/data.
- Added two isolated HTTP tests for Owner/Admin temporary-password reset: one verifies target-session revocation and audit-before-commit behavior; one forces audit insertion failure and verifies password/session changes roll back.
- Files changed: `server/test/authIsolation.test.js`, `README.md`, `docs/PROJECT_STATUS.md`, `docs/IMPLEMENTATION_LOG.md`, `docs/NEXT_TASKS.md`, `docs/KNOWN_ISSUES.md`.
- Database changes: none. No live or demo account/session row was changed.
- Verification: editor diagnostics reported no errors in the changed test file. Full test/build commands could not run because the terminal process container denied access to `C:\ProgramData\ComposerSetup\bin` (WRITE_DAC/access permission error). No provider call or invoice mutation was made.
- Remaining: run the expanded test suite and client build in a working terminal, then complete database/browser auth validation with an owner test session and owner-supplied GST/physical-stock facts.

## 2026-12-15 — Local setup after pulling repository code

- Request: make the pulled repository runnable in the local Laragon environment without rebuilding completed modules or resetting data.
- Installed root, client, and server dependencies; root package metadata was updated with version 1.0.0, and the server watch script was made compatible with older runtimes.
- Added a private ignored `server/.env` using Laragon MySQL defaults and disabled OpenAI provider calls. No real credentials or account passwords were written in project documentation.
- Applied the non-destructive baseline schema and additive migrations 001–004 through MySQL; existing rows were not reset or dropped.
- Downloaded a portable Node.js 20.19.5 runtime at `H:\laragon\node20` and updated the VS Code start tasks to use it.
- Added `server/scripts/setupLocalDatabase.mjs` and `npm --prefix server run db:setup:local` for repeatable baseline setup.
- Verification: `/api/health` returned database connected, `/api/auth/status` returned setup required/available, Vite served HTTP 200, and the UI displayed the first-owner setup screen. No account was created and no business data was changed.
- Remaining: create the owner account through the private setup form only if the user wants local setup, then validate sign-in/browser flows.

## 2026-12-15 — Add sample demo shop and accounts

- Request: provide usable sample data for UI testing so real shop facts do not need to be entered immediately.
- Enhanced `server/src/seedDemo.js` to seed a fictional shop profile, sample HSN/GST metadata, and Owner/Admin, Manager, and Cashier accounts in `voice_ledger_demo` only.
- Demo accounts: `demo.owner@example.test`, `demo.manager@example.test`, and `demo.cashier@example.test`. Passwords are documented in README and must be changed or discarded outside local demo use.
- Verification: enhanced seeder completed with 4 labeled products, 4 synthetic stock movements, 3 demo accounts, and 1 open draft. No live `voice_ledger` business data was modified.
- Remaining: start the demo API/UI if needed; all sample GST/shop values remain explicitly fictional and must not support real invoice confirmation.

## 2026-12-15 — Enable voice transcription opt-in

- Request: enable voice transcription explicitly in private server configuration.
- Set `OPENAI_TRANSCRIPTION_ENABLED=true` in `server/.env`. This only enables the provider gate; `OPENAI_API_KEY` is still empty.
- Restarted the normal API on port 4000. The endpoint will return missing-key 503 rather than calling OpenAI until a valid private key is supplied.
- No provider call, invoice write, database mutation, or secret disclosure occurred.
- Verification: API restarted successfully on port 4000.

## 2026-12-15 — Configure OpenAI transcription key

- Created a dedicated `Grocery Voice Billing` OpenAI API key through the browser, with a 30-day expiration and project-level access.
- Copied the secret directly to private `server/.env` using a local clipboard-only script. The key was not printed, committed, or written to browser code.
- Enabled `OPENAI_TRANSCRIPTION_ENABLED=true` and restarted the normal API on port 4000.
- Verification: API health and auth status remained reachable; boolean-only configuration check reported transcription enabled, key configured, key format valid, and model `gpt-transcribe`.
- No audio was sent to OpenAI and no paid provider transcription was exercised.

## 2026-12-15 — Fix voice proposal main workflow

- Added voice proposal entry and modal support on both Invoices and POS Billing, making the feature accessible to Cashier users who default to POS.
- Changed successful transcription to automatically invoke interpretation, while retaining the manual Interpret button for retry.
- Normalized catalog names by removing the `DEMO ONLY -` prefix and punctuation before exact matching, preventing demo labels from masking ordinary spoken product names.
- Verification: 35 server tests passed, the client production build passed, and edited files had no diagnostics. No live audio/provider or invoice transaction was sent.

## 2026-12-15 — Live voice transcription diagnosis

- Tested microphone recording in the local demo browser and sent a short recording through the API.
- Credential/model verification reached OpenAI successfully. A direct silent WAV transcription probe returned `429 credit_balance_exhausted`.
- Added explicit 429 quota handling to transcription and interpretation routes so the UI reports missing API credits/quota clearly.
- Manual POS entry is unaffected. No invoice or draft was created.
