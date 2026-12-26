# Architecture decisions

## 2026-12-11 — Preserve existing JavaScript stack

Continue the existing React/Vite JavaScript client, Express API, and MySQL database rather than rebuilding or introducing a framework migration.

## 2026-12-11 — Keep voice credentials and audio server-side

Recorded audio is uploaded to the Express API; the OpenAI key stays in `server/.env`. Multer memory storage keeps the bounded request in process memory rather than persisting audio. Audio retention is not enabled.

## 2026-12-11 — Transcription is not invoice authorization

Transcribed text is shown for review and does not itself create or confirm an invoice. Future interpretation must produce a validated proposal and require explicit human confirmation before any financial or inventory mutation.

## 2026-12-11 — Existing invoice schema is only a starter

The existing `clients`, `invoices`, and `invoice_items` tables support the initial generic invoice screen. They are not considered the final grocery schema. Expand with reviewed, versioned migrations; preserve the current local data.

## 2026-12-12 — Voice interpretation is a read-only proposal

Use a separately gated OpenAI interpretation call with strict structured output, then validate the proposal and resolve only unique exact catalog matches via read-only queries. Missing/ambiguous details become clarifications. The endpoint always returns `saved: false`; it cannot mutate invoices, customers, stock, or payments. This keeps voice distinct from authorization and leaves draft/confirmation to a future POS workflow. `OPENAI_INTERPRETATION_ENABLED` defaults off independently of transcription.

## 2026-12-12 — Persist POS drafts separately from invoices

Use random UUID draft IDs, idempotency-key/request-hash protection on initial creation, optimistic versions for edits, and immutable line snapshots for product/unit/price/tax metadata. Subtotals are calculated server-side with integer arithmetic. Do not treat this subtotal as a payable total: shop GST geography/settings and stock state are absent. Confirmation intentionally returns a blocker response and performs no invoice write until stock validation, tax configuration, and authenticated user ownership are available. This preserves the existing generic invoice schema/data and avoids inventing tax or silently issuing an unchecked bill.

## 2026-12-12 — Store shop settings and stock as explicit user data

Use a singleton nullable shop profile and an append-only movement ledger. Do not seed shop name, GSTIN, state, rates, or opening stock. Opening stock is recorded only from an explicitly entered physical count; corrections are reasoned compensating movements. Store both the entered unit/quantity and converted base-unit quantity. The stock ledger is not yet connected to sale confirmation; all shop facts must be owner/CA-verified before tax/confirmation is enabled.

## 2026-12-12 — Remove generic invoice creation, preserve archive

The original one-line service invoice form and `POST /api/invoices` endpoint were removed because they bypass product/unit validation, grocery tax, stock, ownership, and audit controls. Keep `GET /api/invoices` read-only to preserve access to existing historical rows. No tables or data were deleted. New billing remains in POS drafts until safeguards and explicit confirmation are complete. The legacy schema lacks currency metadata, so archived amount currency requires verification.


## 2026-12-12 ? Opaque sessions, explicit owner bootstrap, and role checks

Use scrypt password hashes and random opaque session tokens stored only as SHA-256 hashes in MySQL; issue an eight-hour HttpOnly SameSite=Lax cookie and revoke sessions server-side. The first Owner/Admin account can be created only when the user table is empty and a private `AUTH_BOOTSTRAP_TOKEN` of at least 32 characters is configured. Keep business API routes authenticated, enforce Owner/Admin/Manager/Cashier permissions at the server, and scope cashier drafts to their creator while preserving old drafts as unowned for Owner/Admin and Manager access. Add audit events and exact-origin/Origin checks. Current business and successful authentication mutations insert audit records inside their transaction; rejected bootstrap/login attempts await audit persistence, and storage failures surface as errors. This foundation still needs production compliance review and live validation.

## 2026-12-12 — Transactional self-service password change

Require the current password to authorize self-service credential changes. Update the scrypt hash, revoke all other active sessions, and append the password-change audit event in one MySQL transaction. Preserve the current authenticated session so the user does not get unexpectedly logged out. This narrows audit/write inconsistency for this sensitive operation only; it does not make other audit events transactional.

Allow Owner/Admin to reset another user's password to an owner-chosen temporary password, revoking all target sessions and recording the action in the same transaction. Do not permit this route to change the acting owner's own password; self-service changes require the current password. No email delivery or forced-password-change state is introduced without an approved recovery/delivery policy.


## 2026-12-15 ? Auth/session and isolation validation strategy

Use isolated fake-pool HTTP tests to verify expired/revoked session rejection, session revocation behavior on password change, cashier role restrictions, and per-owner draft access without mutating configured databases. Await rejected bootstrap/login audit writes and surface storage failures rather than swallowing them. Live browser/database validation remains a separate step requiring an owner test credential/session.

## 2026-12-18 - Temporary MySQL integration tests

Run MySQL integration checks only against a per-run database with a generated `voice_ledger_it_<uuid>` name. The test harness creates that database, applies the baseline and numbered migrations, runs HTTP routes with synthetic users/products, verifies it wrote no final invoices, and drops only its own generated database in cleanup. Never target `voice_ledger` or `voice_ledger_demo` with integration tests.

## 2026-12-18 - Customer and supplier contact records

Preserve the existing `clients` table because legacy invoices and POS drafts reference it. Migration 005 adds optional contact fields and an active flag without replacing rows, and introduces a separate supplier table. Cashiers may create/find customers for billing but cannot edit or deactivate customer records; supplier APIs are restricted to Owner/Admin and Manager. These tables store contact records only; balances, ledgers and payment behavior wait for their respective accounting workflows.

## 2026-12-18 - Local demo checkout

Use a feature flag and seeded product checks so local testers can exercise the full POS flow without supplying a real shop GST profile. The sample Maharashtra shop uses demo catalog rates and two fixed destinations. Compute tax with integer paise, extract it for inclusive prices and add it for exclusive prices. Round per line and alternate odd paise between local tax components. This convention is specific to the demo.

Only explicit confirmation of a reviewed saved draft creates a demo receipt. Bind the preview digest to the user, customer, version, destination and bill. Lock the draft and products in stable product order, read committed balances, aggregate repeated items in base units and revalidate before writing. Persist the receipt, movements, draft closure and audit row in one transaction. A unique key permits safe retries. Keep legacy invoices, real payments, shop settings and voice interpretation separate.

## 2026-12-18 - Correct misheard units during proposal review

Keep the transcript editable. Parse whole unit words and apply narrow local interpretations for “leeta”, “pekati” and “4 chehr pekati”. A missing product after an ordinary unit stays unresolved. Preserve repeated entries because they could be intentional, and show combined quantities only within the same product and unit. The cashier can remove unwanted entries, correct the transcript and reinterpret. Changes invalidate earlier review. The speech model, stored inventory, draft persistence and checkout rules remain unchanged.

## 2026-12-18 - Exclude unmatched products from voice bills

Separate matched products and skipped speech in the shared catalog resolver before displaying bill lines. Preserve suggested products for explicit selection in the review screen. A skipped name cannot block valid matches or contribute to their prices, stock checks or totals. Unknown-only input cannot replace a draft. The POS retains its own product, unit and customer checks.

## 2026-12-19 - Sales History and demo adjustments

Keep the legacy invoice archive separate because those invoices have incomplete currency and tax data. Group demo sales by original bill date in India, deducting all subsequent refunds. This measures net sales by sale date. Daily cash activity would require a separate payment ledger.

Use append-only adjustment revisions. Lock the sale before validating the revision, retry key and remaining quantities. Calculate each refund as the difference between cumulative allocations in paise and stock in millionths of the base unit. This reconciles the final return to the original receipt. Lock products in sorted order and commit each adjustment, accepted stock and audit event together. Cancellation requires all items back in saleable stock and no earlier returns.

Generate A4 PDFs locally with PDFKit and Fontsource Latin and Devanagari fonts. Use a separate print stylesheet for browser printing.

## 2026-12-19 — Voice changes and supplier stock

- Local Whisper remains the default. The installed multilingual pipeline falls back to English without a language. The POS uses request-scoped catalog reviews to rank Hindi and English by distinct matched products. Auto returns early for a complete Hindi-pass match with valid quantities and units. Hinglish compares both. The API preloads cached Whisper on local startup. No automatic bill action follows recognition.
- A paid [Sarvam transcription request](https://docs.sarvam.ai/api-reference/speech-to-text/transcribe) requires both server opt-in and POS selection. The adapter sends a short mono WAV and language choice. It keeps credentials on the server, restricts redirects and falls back to the cached model. The normal local catalog matcher handles the transcript.
- Reviewed edits target one existing product, preserve units and reject ambiguous lines. Explicit pronunciation mappings are separate from catalog names. Unknown products remain skipped.
- Demo purchases reuse the existing role checks, product locks, sample tax calculation, cumulative partial-return allocation and immutable stock movements. A confirmation recomputes the reviewed values inside a transaction and commits the receipt or reversal, stock movements and audit together. The supplied rate is per selected unit before GST. Charges are outside the sample tax calculation and reverse on full cancellation only.

## 2026-12-19 — Feature folders and Express application factory

Use the existing Node.js and Express 4 stack. `server/src/index.js` loads environment settings, supplies the pool and opens the listener. `server/src/app.js` exports `createApp(pool)` for startup and HTTP tests. Authentication, origin and role checks run before protected feature routers. Mounting these routers at the root preserves existing `/api` paths and audit records.

Keep related code in `server/src/modules/<feature>` and `client/src/features/<feature>`. The purchase service illustrates how to keep database work independent of Express responses. `withTransaction` owns the connection lifecycle and commits only after the audit callback succeeds. Other established transactional handlers retain their existing locking and retry semantics. Share low-level helpers for stock, request identity, INR formatting, CSV export and browser requests. Keep reusable browser tests under `client/test` and backend tests under `server/test`.

## 2026-12-19 — Demo payment reconciliation

The initial tender breakdown is validated in paise and included in the saved draft preview digest. Demo credit requires a linked customer and explicit owner approval per checkout. Later collections and reversals share the sale row lock. Outstanding balance and simulated refund are calculated from total collections and net merchandise value. Reversals reduce outstanding amounts first. All methods are simulations. No online settlement is asserted.

## 2026-12-19 Owner-controlled transcription

The server enforces a shop-wide selection across tills. Cloud recordings go only to the selected service. OpenAI uses [audio transcription](https://developers.openai.com/api/docs/guides/speech-to-text/) and Gemini uses [generateContent](https://ai.google.dev/api/generate-content) with inline audio. Local Whisper is the fallback. Managed settings use local interpretation and catalog matching. Legacy environment opt-in to OpenAI interpretation applies only until the first settings save.

Keys entered by an owner are encrypted using AES-256-GCM with a fresh IV and provider binding. The server keeps the encryption key outside the database in an ignored file. Restrict file permissions to the service account and keep it outside publicly served directories.

## 2026-12-21 Hindi offline recognition

An optional isolated Python worker keeps Vosk small Hindi loaded. Node sends 16 kHz mono audio over a private pipe. Each utterance gets an independent decoder. The worker gets no API credentials and writes no recordings. The existing catalog checks, operator review and separate saving remain in place.
