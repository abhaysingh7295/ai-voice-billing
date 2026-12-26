# Project status

Updated 2026-12-21 (Asia/Kolkata)

## Stage

Local development with React/Vite, Express, MariaDB and gated sales and supplier purchase simulations. Real grocery invoices and production deployment remain pending.

## Completed baseline

- Read-only historical invoice archive; generic invoice creation was removed because it bypassed grocery POS safeguards.
- MySQL clients, invoice headers, and invoice item schema.
- Additive product catalog API/UI and first versioned migration for units, categories, products, and product-specific unit conversions. GST/HSN remain optional metadata; main-database demo rows are explicitly synthetic and labelled `DEMO ONLY`.
- Customer and supplier contact APIs/UI with search, edit, non-destructive deactivation, role checks and audit events. Migration 005 preserves existing client/invoice rows; active customer lookup is available in POS and local voice matching.
- Migration runner and initial product validation tests.
- API health check and read-only legacy invoice listing. Grocery invoice writes are not enabled.
- Local development setup documented in the root README.
- Local Whisper audio transcription, Hindi/English/Hinglish command parsing, editable proposals and explicit draft changes. An optional Sarvam transcription adapter has simulated response coverage.

## Partial / missing

- Sales History is the main view for owners and managers. It supports confirmed POS bills, filters, CSV, IST period totals, receipt details, printing, PDF, returns and cancellation. Cashiers can open and print their own bills. Historical invoice archive is read-only and sourced from the database. The legacy schema has no currency snapshot, so archived amounts require owner verification before financial use.
- Voice proposals append items to the editable cart. A reviewed single-product command can set quantity or remove one line. Ambiguous, repeated or missing targets require manual intervention. Unmatched words stay outside the cart. Saving and confirming are separate actions.
- POS supports server-owned drafts, product and unit validation, snapshot prices and conversions, optimistic edit versions, idempotent creation, ownership and subtotal previews. Local demo checkout previews inclusive/exclusive sample GST for Maharashtra or Karnataka and checks aggregated stock in base units.
- POS drafts can be resumed, edited, or cancelled; draft persistence is separate from legacy invoices.
- Cart edits update the subtotal immediately. Only an explicit user action on a saved and reviewed demo draft can record simulated payments, deduct demo stock, close the draft and save a receipt. **Recent demo bills** is in POS Billing. Repeated confirmations with the same key and payload return the same receipt.
- Owners and managers have an Inventory screen with search, low-stock filtering, opening and correction forms, recent movements and custom pronunciation aliases. The owner profile and verified opening counts still need actual shop input.
- Local demo purchases support supplier invoices, quantity and unit conversion, batch references, line discounts, sample GST, charges, amount paid, due and credit, receipt history, browser print, partial returns and full cancellation. Stock movements and audits commit with the purchase or reversal.
- Real sales and purchases, verified GST, payment processing, production tax invoices, complete transactional audit guarantees and production security validation remain pending.
- Dashboard analytics, product import/price history, batch/expiry tracking, payments/credit, expenses, real sales returns, accounting reports and reconciliation, backup automation and production deployment are not implemented.
- Migrations 001–009 are applied to local `voice_ledger`. The initial demo seed added three demo accounts, five synthetic products in four categories, seven initial stock movements, two demo customers, two demo suppliers and two drafts. Confirmation consumes stock and closes drafts. Rerunning the seed preserves these changes. The two seeded drafts were subsequently confirmed as demo bills. The shop profile remains blank and the legacy invoice count was zero at verification. The earlier discrepancy over two historical invoices remains unresolved.

## Current technology and runtime

- Frontend: JavaScript, React 18, Vite 6, Lucide, CSS.
- Backend: Node.js, Express 4, mysql2, Multer 2, OpenAI Node SDK.
- The running local database is MariaDB 10.4.32 with InnoDB on 127.0.0.1 port 3306 as configured in `server/.env`. Check the target before restarting or migrating.
- Main app at last check used `http://127.0.0.1:5173` and API `http://localhost:4000`. The private local API configuration enables demo checkout. The repository template defaults to off.
- Local Whisper requires the cached model and no provider key. Paid provider credentials stay on the server.

## Verification and deployment

- Previously verified in local setup: `/api/health` returned database connected; Vite served HTTP 200.
- The Sarvam integration was tested with simulated provider responses. No paid provider was exercised in this update.
- The local API uses Whisper with local catalog interpretation. The health endpoint reported a connected database.
- Production requires verified shop facts and tax cases, real invoice and payment workflows, security and audit review, backups and recovery checks. Demo fixtures must stay separate from live business data.
- Legacy generic invoice write route/UI: removed; invoice archive GET and all historical rows are preserved.
- Auth foundation: additive migration 004 defines users, hashed opaque sessions, audit events, and nullable draft ownership; it is applied locally. `voice_ledger` has one real Owner/Admin and three seeded demo accounts. First-owner bootstrap uses the private server env secret; login and role/account management UI are implemented. Route authorization and cashier draft ownership checks are active. This is not yet production-ready security: throttling is process-local, and browser/deployment validation remains.
- Auth follow-up: signed-in users can change their password after current-password verification. The password update, revocation of other sessions, and password-change audit event are transactional; the current session remains active. Browser and DB-backed auth flow validation has not yet been run.
- Owner/Admin can reset another user's password to an owner-chosen temporary password from Users & roles. That operation transactionally updates the hash, revokes all target sessions, and writes an audit event. No email-based recovery or forced-change-on-next-login flow exists.
- Isolated demo fixture database `voice_ledger_demo` remains the seeder default. An explicit local opt-in also seeded `voice_ledger` with synthetic demo accounts/products/movements, customer/supplier rows, and drafts; fictional shop settings were skipped there. Both modes create no final invoices. Demo services may run at UI/API ports 5174/4001 and target `voice_ledger_demo`.
- A separate verified-business importer is available as `npm --prefix server run db:seed:business`. It requires a completed ignored JSON input file, explicit main-database confirmation, and an active Owner/Admin; it fills only blank profile fields, inserts products or accepts exact matches, adds dated owner-counted opening movements, and records an audit event. It has not been run because verified business inputs have not been supplied.
- Password change is implemented without a schema migration. Mocked and isolated-MySQL tests cover credential verification, session revocation and retaining the current session; browser UI validation remains.
- Owner/Admin password reset is implemented without a schema migration. Mocked and isolated-MySQL tests cover revoking target sessions and transactional audit; browser UI validation remains.

## Verification update (2026-12-18)

- With the documented Node 20.19.5 runtime, all 40 server tests pass and the client production build succeeds.
- `npm --prefix server run test:mysql` uses a uniquely named temporary database, applies the baseline and all migrations, exercises auth, catalog, contacts, drafts, inventory and audit, and removes the generated database. It covers competing demo sales, duplicate requests and the zero-final-invoice safeguard.
- Browser auth/voice validation, real Hindi/Hinglish microphone samples, verified shop/tax inputs, and production review remain outstanding.

- Voice proposal-to-draft review/transfer was implemented in the client without changing the proposal API's read-only behavior or server draft contract. A demo browser flow was previously tested; current browser coverage for stale catalog details and idempotency remains outstanding. Incomplete/ambiguous proposals remain blocked from transfer and can be entered manually in POS.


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

- 2026-12-15: Switched the voice provider default to fully local Whisper via `@huggingface/transformers`; local interpretation uses the server catalog and strict proposal validation. OpenAI credentials are cleared and disabled. 36 server tests and the client build pass; local Whisper runtime was tested successfully.

- 2026-12-15: Offline voice self-test passed. 36 tests and client build passed; local Whisper probe succeeded; normal/demo health passed; authenticated live demo interpretation matched rice and oil locally with `provider:local`, `saved:false`, and no invoice/draft mutation.

- 2026-12-15: Browser-tested voice review and POS transfer on demo UI. Recording, transcript review, local matched products/units, unsaved transfer, server draft save, and draft cancellation succeeded; no final invoice or stock movement was created.

- 2026-12-15: Replaced OfflineAudioContext WAV conversion with manual PCM mono 16 kHz resampling to avoid browser codec conversion failures. Client build and 36-server-test suite pass.

- 2026-12-15: Added local “Toor Dal” alias correction for mishearings such as `word dal`, `tur dal`, and `arhar dal`. The exact live probe resolved quantity 2 to Toor Dal and left unit for review; no bill/draft mutation occurred.

## 2026-12-18 verification of local checkout

42 server tests, isolated database integration and the client build passed. Edge showed the ₹126 demo rice total, cleared the subtotal on removal and blocked a draft containing zero-stock dal. Two local demo receipts later matched six sale movements. No real invoice was issued. The sample rates and cash simulation are for local testing only.

## 2026-12-18 local voice review

The reported oil/tea transcript produced six proposed lines in Edge with a warning about 7 L of oil and 8 packets of tea. Editing to one litre and two packets produced an unsaved ₹372.75 POS preview. All 45 server tests and the client build passed. Live microphone accuracy for the reported speaker remains unverified.

## 2026-12-18 voice product matching

All 47 server tests and the client build passed. An Edge check verified unknown-only input, a manual pick for a partial name and a mixed command. Only the two matched products reached the unsaved POS preview.

## 2026-12-19 Sales History verification

Migration 007 applied locally after a database backup. Edge showed three existing POS bills totalling ₹1,260.00 on 18 December. Search, filters, CSV, mobile sizing, receipt details, print layout, PDF generation, legacy navigation and read-only adjustment previews were checked. All 52 server tests, the isolated database suite and client build passed. Refund writes were tested only in a disposable database. Hardware printing and actual payments remain unverified.

## 2026-12-19 voice, inventory and purchase verification

Migrations 008 and 009 were applied to local `voice_ledger` after a private SQL backup. Checks before and after showed six demo sales, seven drafts, 26 movements, five products and two suppliers. Browser tests left no new purchase, purchase reversal or alias records. The local rice packet conversion is 1 kg, while the seed uses 5 kg. Existing catalog settings were preserved.

All 58 Node tests, the isolated MariaDB integration suite, client build and diff whitespace check passed. Synthetic English speech ran through cached Whisper with model downloads disabled. Headless Edge verified owner and manager access, skipped unknown products, appended items, quantity and removal commands, inventory filtering, history and purchase preview. Purchase confirmation and reversal writes were tested in an isolated database. Real microphone accuracy, paid APIs, printed purchase documents and production accounting remain unverified.

## 2026-12-19 — Code organization

The Node.js backend now builds an Express app from an injected pool. Feature routers live in `server/src/modules`. Purchase HTTP handling and business logic are separated. React features live under `client/src/features` with layout and shared utilities alongside them. Existing migrations and data remain in place. Root checks passed for 60 server and four client tests, the disposable MariaDB suite and the production build. Payment and ledger implementation remains pending.

## 2026-12-19 — Workspace cleanup

The workspace now has 12 VS Code tasks for local startup, setup, testing, builds and demo workflows. The Windows tasks use the local Node 20 path and inherit the configured database port. Both packages are independent of the repository root package. Database setup, integration tests, local transcription checks and optional provider diagnostics remain available under `server/scripts`.

## 2026-12-19 — Demo payment management

Migration 010 applied to local `voice_ledger`. POS supports simulated cash, UPI, card, bank transfer, split tender and owner-approved credit for linked customers. Sales History shows balances, collection history, return allocations and an outstanding filter. Owners and managers can collect a balance after review. Printed receipts, PDF data and sales CSV include payment information. No payment gateway, provider reconciliation or consolidated party ledger is implemented.

## 2026-12-19 Voice settings

Migration 011 applied locally. Owners can select Local Whisper, OpenAI, Google Gemini or Sarvam, manage keys and set a default language. Local Whisper remains active. Automated provider tests used mocked responses. Live cloud accuracy and account access remain unverified.

## 2026-12-21 Hindi checkout rehearsal

The local POS preloads cached Whisper, checks the first Auto result against the catalog and displays elapsed time. Six additional demo products and the dal alias are available locally. The eight-item typed Hindi example matched seven. Real counter recordings still require testing.

The local parser now separates phonetic Hindi Toor Dal and rice with spoken KG. A repeated unitless dal line stays separate for review.

Duplicate API launches report the occupied port and health URL. The original process stays running.

Unnumbered voice lists now produce editable proposals. Missing quantities and units block preparation until supplied. Unknown products stay skipped.

## 2026-12-21 Local Hindi recognition

Installed and tested Vosk Hindi on the local workstation. Shop selection remains local with Auto. Hindi uses Vosk directly. English and Hinglish retain Whisper. Counter accuracy remains unverified.

Malformed Hindi units such as kilowatt now isolate the unclear phrase and preserve the preceding matched product. Audio recognition may still omit items.
