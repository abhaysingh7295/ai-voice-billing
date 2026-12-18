# Project status

Updated 2026-12-19 (Asia/Kolkata)

## Stage

Local development with a running React/Vite UI, Express API, MySQL-compatible database and gated POS demo checkout. Real grocery invoices and production deployment remain pending.

## Completed baseline

- Read-only historical invoice archive; generic invoice creation was removed because it bypassed grocery POS safeguards.
- MySQL clients, invoice headers, and invoice item schema.
- Additive product catalog API/UI and first versioned migration for units, categories, products, and product-specific unit conversions. GST/HSN remain optional metadata; main-database demo rows are explicitly synthetic and labelled `DEMO ONLY`.
- Customer and supplier contact APIs/UI with search, edit, non-destructive deactivation, role checks and audit events. Migration 005 preserves existing client/invoice rows; active customer lookup is available in POS and local voice matching.
- Migration runner and initial product validation tests.
- API health check and read-only legacy invoice listing. Grocery invoice writes are not enabled.
- Local development setup documented in the root README.
- Browser audio recording and server-side transcription request path implemented in the current task; actual provider transcription remains unverified until an OpenAI API key is configured and the explicit provider opt-in is enabled.

## Partial / missing

- Sales History is the main view for owners and managers. It supports confirmed POS bills, filters, CSV, IST period totals, receipt details, printing, PDF, returns and cancellation. Cashiers can open and print their own bills. Historical invoice archive is read-only and sourced from the database. The legacy schema has no currency snapshot, so archived amounts require owner verification before financial use.
- Local voice proposals support editable transcripts, typed commands, review of suggested corrections, removal of repeated lines and explicit transfer to an unsaved POS draft. Saving and confirming are separate user actions. The optional external provider remains unverified. Unknown and ambiguous products appear under **Skipped products**. Only active catalog matches or explicitly selected products can enter the draft.
- POS supports server-owned drafts, product and unit validation, snapshot prices and conversions, optimistic edit versions, idempotent creation, ownership and subtotal previews. Local demo checkout previews inclusive/exclusive sample GST for Maharashtra or Karnataka and checks aggregated stock in base units.
- POS drafts can be resumed, edited, or cancelled; draft persistence is separate from legacy invoices.
- Cart edits update the subtotal immediately. Only an explicit user action on a saved and reviewed demo draft can record simulated cash, deduct demo stock, close the draft and save a receipt. **Recent demo bills** is in POS Billing. Repeated confirmations with the same key and payload return the same receipt.
- Shop profile/GST registration fields and an append-only inventory movement ledger are available in Shop Settings. Verified business details and opening counts remain unset; adjustment-out is server-validated to prevent negative stock.
- Real sales and purchases, verified GST, payment processing, production tax invoices, complete transactional audit guarantees and production security validation remain pending.
- Dashboard analytics, product import/price history, batch/expiry tracking, purchase entry/returns, payments/credit, expenses, real sales returns, accounting reports and reconciliation, backup automation and production deployment are not implemented.
- Migrations 001–007 are applied to local `voice_ledger`. The initial demo seed added three demo accounts, five synthetic products in four categories, seven initial stock movements, two demo customers, two demo suppliers and two drafts. Confirmation consumes stock and closes drafts. Rerunning the seed preserves these changes. The two seeded drafts were subsequently confirmed as demo bills. The shop profile remains blank and the legacy invoice count was zero at verification. The earlier discrepancy over two historical invoices remains unresolved.

## Current technology and runtime

- Frontend: JavaScript, React 18, Vite 6, Lucide, CSS.
- Backend: Node.js, Express 4, mysql2, Multer 2, OpenAI Node SDK.
- Local database runs MariaDB 10.4.32 with InnoDB through mysql2 on Laragon.
- Main app at last check used `http://127.0.0.1:5173` and API `http://localhost:4000`. The private local API configuration enables demo checkout. The repository template defaults to off.
- AI key: not configured in the repository template; actual transcription requires a private server `.env` value.

## Verification and deployment

- Previously verified in local setup: `/api/health` returned database connected; Vite served HTTP 200.
- Current transcription and interpretation implementations: not verified against OpenAI; both are independently disabled by default.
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
