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

## 2026-12-15 — Fully local/offline voice proposal

- Installed `@huggingface/transformers` and `node-wav` for local server-side Whisper transcription.
- Added browser 16 kHz WAV conversion and local catalog-backed transcript parsing.
- Set `VOICE_PROVIDER=local` and disabled the OpenAI transcription/interpretation flags. OpenAI key removed from `server/.env`.
- Verification: 36 server tests passed, client build passed, and a 1-second local WAV probe returned a local transcript. No paid provider call was made.
- Remaining: improve Hindi/Hinglish parsing with more aliases and real microphone/audio validation on the target language/hardware.

## 2026-12-15 — Offline voice self-test complete

- Self-test ran 36 server tests and a successful client build.
- Local Whisper runtime transcribed a 1-second local WAV probe; no OpenAI call was used.
- Normal and demo APIs returned database-connected health responses on ports 4000 and 4001.
- Authenticated demo interpretation for `Do kilo basmati rice aur ek litre mustard oil add karo` returned `provider: local`, matched both demo products and units, with `saved:false` and no draft/invoice write.
- No live invoice or draft mutation was performed.

## 2026-12-15 — Front-end voice proposal test

- Tested the signed-in demo Owner flow on POS Billing.
- Microphone recording entered Listening state and stopped successfully; the transcript review modal showed both demo items and resolved units.
- Local interpretation matched 2 kg basmati rice and 1 litre mustard oil; `saved:false` and confirmation remained unavailable.
- Prepared both items into an unsaved POS draft. Fixed POS unit dropdown normalization for API conversion fields (`unitId/unitCode/unitLabel`) and deduplicated the base unit.

## 2026-12-15 — Browser voice proposal front-end test

- Tested the signed-in demo Owner on the POS voice flow.
- Microphone entered Listening state and stopped successfully; local transcript review showed basmati rice and mustard oil proposals with resolved units.
- Prepared both lines into unsaved POS state and verified unit dropdowns.
- Saved a separate one-line basmati rice demo draft through the browser; the server returned open version 1 and ₹120 subtotal.
- Cancelled the demo draft through the browser; no invoice or inventory movement was created.

## 2026-12-15 — Browser WAV conversion fix verification

- Replaced the browser WebM decode/conversion path with direct Web Audio PCM capture and 16 kHz WAV encoding.
- Verified on the demo UI that the microphone enters Listening, stops, uploads local WAV, transcribes, and opens proposal review.
- The final live silence probe transcript was `Thank you for watching` and produced clarification-only proposal state; no invoice or draft was created.

## 2026-12-15 — Fix Toor Dal transcript mishearing

- Added local transcript normalization for `word dal`, `world dal`, `tur dal`, `arhar dal`, and similar variants.
- Added catalog alias matching for Toor Dal.
- Added Hindi language hinting for local Whisper when configured as `auto`.
- Live probe for `Add 2 word dal` returned Toor Dal, quantity 2, unresolved unit, `saved:false`, and provider `local`.

## 2026-12-15 — Fix voice proposal modal scrolling

- Added a bounded desktop/mobile voice modal height.
- Split the fixed header from a separate overflow-y scroll region.
- More voice item rows now remain accessible without expanding the page or viewport.

## 2026-12-15 — Keep missing four-item voice proposals visible

- Added segment-based local parsing for quantity/unit/item sequences.
- Live probe for `2 kg past materialize add 1 liter mustard oil add 1 packet tea add 2 kg toor dal` retained all four rows.
- `past materialize` remains unresolved instead of being silently dropped and exposes an Open Products action.
- Mustard oil, Tea Pack, and Toor Dal matched demo catalog records; no provider call or draft/invoice write occurred.

## 2026-12-18 - Isolated MySQL integration and auth validation

- Request: continue all documented pending tasks while preserving existing modules/data and identifying owner/CA dependencies.
- Added `server/scripts/testMysqlIntegration.mjs` and the `test:mysql` package script. Each run creates a UUID-named `voice_ledger_it_...` database, applies the baseline plus migrations 001-004, runs synthetic HTTP workflows, then removes only its generated database. It has an explicit namespace guard and does not target `voice_ledger` or `voice_ledger_demo`.
- Database-backed HTTP coverage now exercises first-owner bootstrap, login, cashier creation, password change, revocation of other sessions, Owner/Admin password reset, logout, draft idempotent replay and conflict, stale edit rejection, cashier draft isolation, create/edit/cancel, opening-stock idempotency, negative-stock rejection, and transactional audit rows. It verifies zero final invoices were created.
- Updated project status, next tasks, known issues, API documentation, and architecture notes. No persistent schema change or live/demo database mutation was made; the temporary test database was dropped after each successful run.
- Verification using Node.js 20.19.5: `npm test` passed (40 tests); `npm run build` passed; `npm --prefix server run test:mysql` passed and reported cleanup. An initial invocation with the system Node 10 failed because it cannot run Node's test runner or Vite; rerunning with the project-documented portable Node 20 runtime succeeded.
- Remaining dependencies: actual legal shop/GST facts and dated physical counts from the owner/CA, approved tax and payment policies, real Hindi/Hinglish microphone samples, browser auth/voice validation, and deployment/backup decisions. No provider call or final invoice was made.

## 2026-12-18 - Customer and supplier contact records

- Continued the pending application modules in the master prompt. Added migration `005_customer_supplier_records.sql`, preserving all existing `clients` and invoice rows while adding optional mobile/GSTIN/address/notes and deactivation fields; created the supplier contact table.
- Added authenticated customer/supplier search, read, create, replace and deactivate APIs with validation, transactional audit events and role controls. Cashiers can search/create customers for POS lookup; edits and supplier operations require Owner/Admin or Manager. Inactive customers cannot be selected for a new draft or voice match.
- Added Customers and Suppliers pages with search and edit/deactivate controls, plus active customer suggestions in POS. Contact records do not imply payment history, customer balances or supplier ledgers.
- Applied migration 005 to the configured local `voice_ledger` database. It was additive only and preserved historical client/invoice rows; no business record was added or removed.
- Extended the isolated MySQL integration run to cover customer/supplier CRUD, duplicate email handling, role restrictions, audit events, inactive customer rejection and POS customer selection. `npm --prefix server run test:mysql` passed. Full `npm test` (40 tests) and `npm run build` passed with Node 20.19.5.
- Remaining: purchase/supplier ledger and payment workflows, customer balances/credit, batch/expiry, product import/history, actual customer/supplier data import, browser UI validation and the owner/CA dependencies recorded above.

## 2026-12-18 - Verify configured database row counts

- Read-only inspection of configured MySQL `voice_ledger` found one `app_users` row and zero `clients`, `invoices`, `products`, `inventory_movements`, `invoice_drafts`, and `suppliers` rows; all five migrations are recorded.
- This conflicts with older project status/log entries that recorded two historical invoices. No data deletion was performed in this task: migration 005 only added columns/table/indexes, and integration data was created and removed only in unique temporary test databases.
- The discrepancy's timing and cause cannot be established from the current workspace. Updated current status and known issues; kept append-only historical log entries intact. Do not attempt to invent or restore records from an unverified source.
# 2026-12-18 — Explicitly seed local main database with demo fixtures

- Added an explicit `SEED_DATABASE_NAME=voice_ledger` plus `ALLOW_MAIN_DATABASE_SEED=true` opt-in guard to the demo seeder. The default remains the isolated `voice_ledger_demo` database.
- Main database seed now creates/reuses only clearly labeled synthetic demo categories/products, four non-physical opening movement fixtures, three demo role accounts, and one open demo draft. It skips fictional shop/GST profile settings. Existing unrelated rows are preserved; no final invoice or real client is created.
- Ran the main-database seeder twice successfully; both runs reported four products, four movements, three demo accounts, and one open draft, demonstrating repeatability. Direct MySQL inspection confirmed 4 total users (1 existing Owner/Admin + 3 demo accounts), 4 demo products, 3 demo categories, 4 demo movements, 1 open demo draft, zero invoices/clients/suppliers, and a blank shop profile. `node --check server/src/seedDemo.js` passed. No invoice/client or other existing business rows were deleted.
- Updated setup, status, next-task, and known-issue documentation to describe the explicit opt-in and synthetic-only data. Older historical-invoice count discrepancy remains unresolved; no data was deleted.
# 2026-12-18 — Prepare verified business data importer

- Added `server/src/seedBusinessData.js` and `db:seed:business`. It is gated to `voice_ledger` with an explicit confirmation value and requires a private owner-supplied JSON file. It validates shop/GST status, product master fields, tax verification attribution when HSN/GST is provided, and dated physical-count provenance.
- The import runs in one transaction, requires an active Owner/Admin, fills only blank shop fields, inserts products/categories/conversions or reuses exact product matches, refuses conflicts, records opening counts idempotently, and writes an audit event. It does not touch DEMO fixtures or create invoices/customers/payments.
- Added an empty example JSON template and ignored the private `server/business-data.seed.json`. Documented the workflow. Importer was not run because actual verified shop/product/count values have not been supplied. No migration or database data change was made for this task.

# 2026-12-18 — Recalculate edited POS draft totals

- Fixed the saved POS draft editor showing the previous server subtotal after a line was removed. The visible line totals and subtotal now recalculate locally from the saved price, quantity, and unit-conversion snapshots as items change.
- Marked the amount as a local preview until the user explicitly saves changes; server draft behavior and invoice confirmation safeguards are unchanged.
- No tests or build were run for this UI fix.

# 2026-12-18 — Expand local demo data for validation scenarios

- Expanded the explicitly gated local demo seed with an inactive product, synthetic active/inactive customers, two demo suppliers, a customer-linked multi-item draft, and idempotent adjustment movements that produce below-reorder Rice, zero-stock Dal, and increased Oil stock. Existing synthetic shop settings remain skipped in `voice_ledger`; no final invoices or invalid rows are generated.
- Ran the main-database seeder twice. Both runs reported five products, seven movements, two customers, two suppliers, three demo accounts, and two open drafts. Direct MySQL inspection confirmed Rice 4 kg, Dal 0 kg, Oil 22 L, Tea 30 packets, inactive sample at 0, zero invoices, and blank shop settings.
- Authenticated HTTP checks confirmed the inactive product/customer are hidden from normal lookup and appear when explicitly including inactive records. Attempting a 1 kg outbound adjustment on zero-stock Dal returned 409 and left its balance at zero; session was logged out afterward.
- Verification: all 40 server tests passed, MySQL integration checks passed against a temporary isolated database, and the client production build passed.

## 2026-12-18 - Demo GST preview, stock validation and POS confirmation

- Backed up the local database, then ran `npm.cmd run db:migrate` in `server`. Additive migration `006_demo_sales.sql` created the receipt table. Enabled demo checkout only in the private local configuration and restarted the API. The template defaults to off. Disable the flag and restart to stop new demo checkout without losing records.
- Added `server/src/demoCheckout.js` and shared draft validation and pricing in `server/src/draftItems.js`. Updated `invoiceDrafts.js` and `shopInventory.js` for server previews, ownership, demo eligibility, product locking, aggregate availability, idempotent confirmation, audit and sale movements. Updated the demo seeder message for closed drafts. The real shop profile, payments and legacy invoices remain separate.
- Updated `client/src/PosPage.jsx` and `ShopSettingsPage.jsx`, added `DemoCheckout.jsx` and `demoCheckout.css`. The POS displays sample GST, shortages and recent receipts. Reviewed voice proposals still require the user to save and confirm separately.
- Edge and authenticated local HTTP checks showed 1 kg demo rice at ₹120 plus ₹6 tax, split locally or charged as demo IGST. Removing the line reset the subtotal to ₹0. The initial dal shortage blocked confirmation. Main-database checks were read-only for checkout. A later read found two confirmed demo receipts at ₹682.50 and ₹288.75 with six corresponding sale movements and zero legacy invoices.
- Separate disposable database checks exercised conversions, duplicate quantities, mixed inclusive/exclusive prices, customer access, changed price and destination, stale versions, concurrent sales and replay. Historical prices stayed fixed. A second sale for the last 1.5 kg failed and stock ended at zero.
- Added regression cases in `server/test/invoiceDrafts.test.js` and `server/scripts/testMysqlIntegration.mjs`. In `server`, `npm.cmd test` passed 42/42 and `npm.cmd run test:mysql` passed and removed its temporary database. In `client`, `npm.cmd run build` passed. `git diff --check` passed with line-ending warnings.
- Real billing still requires verified business and tax data, approved calculations and receipt requirements. Sample GST and cash figures serve local testing only.

## 2026-12-18 - Review misheard oil and tea commands

- Reproduced the unit-prefix bug. The parser consumed the first letter of “leeta” as the unit and attached the next phrase to the product name. Updated `server/src/localVoice.js` to use whole-unit aliases, flag likely “packet tea” readings and preserve the individual quantities. Updated `server/src/voiceInterpret.js` to leave missing products unresolved without searching for an empty string.
- Updated `client/src/App.jsx`, `PosPage.jsx`, `VoiceProposalReview.jsx` and `voiceProposal.css`. Cashiers can type or edit a transcript, reinterpret it, inspect repeated totals and remove individual entries. The reinterpret button now sends the text instead of a click event. Flagged proposals require review before transfer and edits clear the previous review.
- Added regression cases in `server/test/voiceInterpret.test.js`. In `server`, `npm.cmd test` passed 45/45. In `client`, `npm.cmd run build` passed. `git diff --check` passed with existing line-ending warnings. Restarted the local API.
- Used an isolated Edge profile with the authenticated local POS. Pasting the reported transcript yielded six rows with 7 L of mustard oil and 8 packets of tea across the repeated entries. Unchecked transfer was blocked and removal reset the check. Editing to one litre and two packets produced a ₹372.75 unsaved preview. Signed out without saving or confirming a bill. No schema change. The microphone audio and external provider were not tested.

## 2026-12-18 - Skip unmatched products in voice billing

- Reproduced a mixed command that placed an unknown product in the proposed bill and stopped the other products reaching POS. Updated `server/src/voiceInterpret.js` and `server/src/localVoice.js` to separate unmatched products from bill items in the shared catalog lookup. Matched products still require valid units and quantities.
- Updated `client/src/VoiceProposalReview.jsx` and `client/src/voiceProposal.css` to show skipped speech separately. A candidate may be included through explicit selection. The API now returns skipped entries in `proposal.unmatchedItems`. No database migration was needed.
- Updated `server/test/voiceInterpret.test.js`. In `server`, `npm.cmd test` passed 47/47. In `client`, `npm.cmd run build` passed. `git diff --check` passed with existing line-ending warnings. Restarted the local API.
- Used typed transcripts in an isolated, authenticated Edge session. Unknown-only input disabled preparation. “Oil” stayed skipped until Mustard Oil was explicitly chosen. For a mixed command the POS preview contained only 1 litre of mustard oil and 2 packets of tea at ₹372.75. Signed out without saving or confirming. No audio or external provider was tested.

## 2026-12-19 - Sales History, receipts and demo returns

- Added `client/src/SalesHistoryPage.jsx`, `SaleDetails.jsx` and `salesHistory.css`. Updated `App.jsx`, `PosPage.jsx` and `DemoCheckout.jsx` for navigation, the legacy archive and receipt status. Added period totals, customer and bill search, date and status filters, CSV, print, PDF and explicit two-step simulated refunds.
- Added `server/src/salesHistory.js`, `demoReversals.js` and `receiptPdf.js`, registered routes and reused draft, stock and audit code. Installed PDFKit and Fontsource Noto Sans Devanagari with install scripts disabled. Backed up local `voice_ledger` and ran `npm.cmd run db:migrate` in `server`. Additive migration `007_demo_sale_reversals.sql` applied. Restarted the local API.
- Added `server/test/salesHistory.test.js` and extended `server/scripts/testMysqlIntegration.mjs`. In `server`, `npm.cmd test` passed 52/52 and `npm.cmd run test:mysql` passed. The disposable database verified cashier limits, concurrent retries, rejected excess returns, partial and full refunds, damaged goods excluded from stock, cancellation, net totals, PDF responses and audit counts. Its cleanup removed the temporary database.
- `npm.cmd run build` in `client` passed. `git diff --check` passed with existing CRLF warnings. In isolated Edge sessions verified three bills, customer and bill search, date/status filters, CSV rows, desktop/mobile layout, partial and cancellation previews, print output, PDF and legacy navigation. Rendered a sample PDF with a Hindi name via the Windows PDF reader. Local data remained at 3 demo sales, 0 reversal rows and 0 legacy invoices. Hardware printing, real refunds and tax invoices remain outside the demo.

## 2026-12-19 — Voice commands, inventory and demo purchases

- Reused the POS editor and existing inventory ledger. Added local Hindi and English recognition passes, Hinglish and Devanagari normalization, pronunciation aliases, reviewed single-product quantity and removal commands, and optional paid Sarvam transcription with local fallback. New additions preserve the current cart. No interpretation saves or confirms a bill.
- Added Inventory and Purchases for owners and managers. Fixed alternate unit display in stock corrections. Added reviewed demo supplier receipts, pre-tax unit rates and discounts, sample GST, charges, paid amounts, outstanding balances, history, browser print and partial returns or cancellation. Supplier invoices and reversals use stock locks, idempotency, append-only movements and transactional audits.
- Backed up local `voice_ledger` and ran `npm run db:migrate` on port 3307. Migrations 008 and 009 only added tables. Restarted the API on port 4000 and verified the UI at `http://127.0.0.1:5173` returned 200 and its health proxy reported a connected database. No reseeding was performed.
- Ran `npm test` in server (58 passed), `npm run test:mysql` against disposable databases, `npm run build` in client and `git diff --check`. Isolated checks included aliases, role restrictions, duplicate and stale purchase requests, concurrent returns, insufficient stock, cancellation, retry behavior and rollback on audit failure.
- Tested cached Whisper with synthetic English speech. Tested voice additions, skipped products, quantity edits, removals, stock filtering, movement history and purchase preview in isolated Edge profiles. An initial packet test assumed the fixture conversion of 5 kg. A database check showed the current product uses 1 kg. Updated the order editor to display the live conversion and verified the preview against it. Removed the temporary browser profiles.
- Main business counts remained six demo receipts, seven drafts and 26 stock movements. No test purchases or aliases were saved there. No paid service was contacted for transcription. Actual shop speech, physical printing and real tax/accounting workflows still need validation.

## 2026-12-19 — Express and React structure review

- Reviewed the master prompt, project memory and existing source. Separated Express app creation from the listener, grouped feature routers, extracted archive and voice routes and centralized JSON errors. Aligned the archive role guard with Express trailing-slash matching.
- Extracted inventory arithmetic, request hashing and transaction management. Separated supplier purchase routes from their service. Preserved the existing SQL, request hash format, authentication order and audit paths.
- Reorganized the React features. Split out the sidebar, archive, voice recording hook, WAV encoder, review controls, purchase editor and totals. Shared API, currency and CSV utilities now serve multiple features. The archive export uses the same spreadsheet escaping as sales history.
- Added Express app, transaction, WAV and request tests. Moved cart tests into the client suite. Root `npm test` passed 60 server and four client tests. `npm run test:mysql` passed on a disposable database. `npm run build` and `git diff --check` passed. Checked 129 relative imports across 74 JavaScript and JSX files. No lint command was configured.
- Restarted the API with port 3307 for MariaDB. Headless Edge exercised manager navigation, legacy archive, voice text edits, inventory history and purchase preview. The health proxy reported a connected database. No migration, seeding, main database purchase or bill confirmation was performed. Real microphone input and paid providers were outside this check.

## 2026-12-19 — Remove obsolete workspace files and code

- Reviewed project memory and traced application imports. Replaced 135 accumulated editor tasks with 12 project tasks. Removed three one-off voice probes covered by automated tests, two machine-specific forced restart scripts, a clipboard key helper and a standalone scrypt diagnostic.
- Removed the unused local root dependency from client and server manifests and lockfiles and unlinked both matching dependency junctions. Removed an unused WAV import and 74 obsolete CSS selectors. Kept dynamic status and color classes, PDF fonts and optional provider checks.
- Verified the 12 task targets, relative import reachability, both dependency lists, `npm test` (64 passed), `npm run test:mysql` in a disposable database and `npm run build`. npm reported three extraneous installed packages that the server lockfile records as optional Sharp WebAssembly dependencies. Those managed files were left in place.
- Headless Edge passed manager navigation, typed voice edits and removal, inventory history and purchase preview. The local health proxy reported a connected database. No migration or seeding was performed.

## 2026-12-19 — Demo payment management

- Added checkout payment plans, owner approval for credit on linked customers, append-only later collections, receipt history, due filtering and reversal allocations. Split and partial payment rules live in `server/src/modules/payments`. The POS and sales screens reuse `client/src/features/payments`. No real funds are transferred.
- Backed up the main local database and applied additive migration 010 on port 3307. Restarted the API. Verified six receipts, eight drafts and 29 stock movements remained unchanged, with zero later collections recorded on main.
- `npm test` passed 64 server and four client tests. `npm run test:mysql` passed in a disposable database after correcting a stock expectation for the extra half-kilo test sale. Verified stale plans, denied cashier collection, competing collection attempts, retries, overpayment and a return reducing debt by ₹23 and refunding ₹8.50. Client production build and whitespace checks passed.
- Headless Edge opened an existing receipt. No open draft was available. Enabled pre-save payment preview and checked a ₹162.75 split plus overpayment rejection without submitting a bill. Only isolated API tests wrote payments. Physical print and external payment processing remain unverified.

## 2026-12-19 Admin voice provider selection

Added owner settings, encrypted credential management, OpenAI and Gemini audio adapters and a read-only provider display at the till. Preserved review and local fallback. Backed up voice_ledger on port 3307, applied only migration 011 and restarted the API. Counts remained at 7 receipts, 34 inventory movements and 10 drafts.

Passed 69 server tests, 4 client tests, isolated MySQL integration and client build. Edge checked provider choices, masked fields, POS local display and a typed proposal with one skipped item. No main settings save, real provider call or bill confirmation in the browser check.

## 2026-12-21 Restore local sign-in

Removed stale port 3307 overrides from VS Code tasks. Restarted the app using MariaDB on the configured port 3306. Verified database health, demo Owner/Admin login, protected voice settings access and logout through the UI proxy. No password reset or seeding.

## 2026-12-21 Hindi grocery proposal and local speed

Backed up voice_ledger, ran the transactional voice fixture seeder twice (6 then 0 added), and mapped dal to Toor Dal as requested. Mixed unit and unitless speech now stays separated. Added cached startup, catalog-aware language selection and a combined POS proposal response. Restarted locally. Passed 71 server and 4 client tests, build and disposable MySQL checks. Through the POS proxy the Hindi text returned seven matches, two missing units and one unknown item. Explicit bottle and packet wording resolved all seven units. A synthetic English recording returned two proposed items in 865, 845 and 752 ms in Auto. No live Hindi audio or cloud test. No invoice saved.

## 2026-12-21 Hindi unit and product spellings

Reproduced merged dal and rice lines. Added phonetic Toor Dal, kg and rice variants and a warning for a repeated product missing a unit. Passed 72 server and 4 client tests. Restarted the app and checked the typed four-line example via the POS proxy. No bill saved. Live microphone input remains unverified.

## 2026-12-21 Duplicate API startup

Moved local voice preload after successful listen. Verified that a second API launch on occupied port 4000 exits with code 1 and a short message. The original UI on 5173 still reported a connected database.

## 2026-12-21 Product names without quantities

Added a local fallback for unnumbered product lists, using longest complete active product and alias phrases. Added a manual Atta suggestion for Arta. Prefer language candidates with matched quantities and units over bare lists. Verified four matches and one skipped term against the local catalog. Passed 73 server and 4 client tests.

## 2026-12-21 Offline Hindi speech

Compared Whisper Tiny, quantized Whisper Small and Vosk Hindi with synthetic Hindi audio. Installed Vosk locally, retained Whisper Tiny and removed temporary benchmark files. On the seven-product test the POS returned all expected products and quantities in 1.64 seconds in Hindi and 1.59 seconds in Auto. The dal alias and a flagged salt correction were necessary. Two shorter Hindi clips passed. The English clip matched in Auto (3.41 seconds) and English (0.98 seconds). Passed 74 server tests, 4 client tests, isolated database integration and build. No live customer recordings, paid calls or bill saves.

## 2026-12-21 Preserve products around unclear units

Separated a quantity followed by a malformed unit from the preceding product. Added a review warning and regression test. Passed 75 server and 4 client tests. Confirmed five matches plus one skipped phrase through the POS proxy and seven matches after correcting the phrase. No recording was available and no bill was saved.
