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
