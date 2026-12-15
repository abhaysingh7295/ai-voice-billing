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
