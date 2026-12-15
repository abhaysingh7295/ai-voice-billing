# API documentation (current implementation)

All responses are JSON. Except `GET /api/health`, `GET /api/auth/status`, `POST /api/auth/bootstrap`, `POST /api/auth/login`, and `POST /api/auth/logout`, API routes require an authenticated server-side session. Sessions use an HttpOnly, SameSite=Lax cookie and expire after eight hours. Browser origins are restricted by `AUTH_ALLOWED_ORIGINS`; configure exact production origins and HTTPS before deployment.

## `GET /api/health`

Returns `{ "status": "ok", "database": "connected" }` when MySQL is reachable; otherwise responds 503.

## Authentication and users

- `GET /api/auth/status` â€” public; returns whether first-owner setup is required and whether `AUTH_BOOTSTRAP_TOKEN` is configured.
- `POST /api/auth/bootstrap` â€” public only while no accounts exist; requires `{ "bootstrapToken", "displayName", "email", "password" }`; creates the first Owner/Admin, starts a session, and records the event transactionally. Password length is 12â€“200 characters. The server environment token must be private; the endpoint is disabled after bootstrap.
- `POST /api/auth/login` â€” public; accepts email/password, sets an opaque HttpOnly session cookie and records the successful login in the same transaction; five failed attempts per IP/email per 15-minute window are throttled in process memory.
- `POST /api/auth/logout` â€” revokes the current session and writes its audit event transactionally, then clears its cookie.
- `GET /api/auth/me` â€” returns the current user or 401.
- `POST /api/auth/password` â€” authenticated self-service password change; accepts `{ "currentPassword": "...", "newPassword": "..." }` with a 12â€“200 character new password. Verifies the current password, updates the hash, revokes the user's other active sessions, and writes the `auth.password_changed` audit event in the same transaction. The current session remains active.
- `PUT /api/auth/users/:id/password` â€” Owner/Admin only; accepts `{ "temporaryPassword": "..." }` (12â€“200 characters), updates another user's password, revokes all their sessions, and writes the reset audit event transactionally. Owners cannot use this route on their own account; use `POST /api/auth/password`. The temporary password must be communicated separately and securely; email reset delivery is not implemented.
- `GET /api/auth/users`, `POST /api/auth/users`, `PATCH /api/auth/users/:id/role`, `PATCH /api/auth/users/:id/status` â€” Owner/Admin only. Account creation requires display name, email, password, and one of `Owner/Admin`, `Manager`, or `Cashier`. Deactivation revokes sessions and at least one active Owner/Admin must remain. Account creation, role changes, and activation/deactivation are committed atomically with their audit event; audit failure rolls back the change.

Owner/Admin and Manager may mutate catalog and inventory; only Owner/Admin may read/write shop settings and administer users. Cashiers may access normal catalog reads and their own POS drafts; Owner/Admin and Manager may access all drafts, including legacy drafts without an owner. The legacy invoice archive is unavailable to Cashiers. All data APIs are authenticated. User administration and successful bootstrap/login/logout/password operations are recorded transactionally in `audit_events`. Rejected bootstrap/login attempts await audit persistence; if audit storage fails, the request returns a server error instead of silently discarding the event. Current successful database mutation routes insert audit rows inside the same business transaction; production compliance review and database-backed validation remain outstanding.

## `GET /api/invoices?status=Pending&search=north`

Read-only archive endpoint returning up to 100 historical legacy invoices, optionally filtered by status and invoice/client name. Each result includes invoice id, customer, email, amount, dates, status, and the first line description. The old generic invoice schema has no currency snapshot; the grocery UI displays these amounts as INR, so historical currency must be verified before relying on it.

There is intentionally no `POST /api/invoices` endpoint. Generic one-line invoice creation was removed because it bypassed grocery POS draft, stock, GST, ownership, and audit safeguards. Use POS drafts for preparation; confirmation remains blocked. Existing invoice tables and historical records are preserved.

## `POST /api/voice/transcribe`

Content type: `multipart/form-data`; required field `audio` with a supported browser recording (WebM, MP4, MPEG, WAV, OGG, FLAC, or MPGA). Upload is limited by `VOICE_MAX_UPLOAD_MB` (default 10 MB). Returns `{ "transcript": "...", "model": "gpt-transcribe" }`. Provider calls require both `OPENAI_TRANSCRIPTION_ENABLED=true` and a server-side `OPENAI_API_KEY`; the explicit opt-in defaults off to avoid unintended billable requests. Responds 503 when disabled or unconfigured, 400 for malformed/missing/unsupported audio, 413 when over the limit, 422 if no speech is returned, or 502 when the provider is unavailable.

The route transcribes only. It does not interpret commands, look up grocery products, or create/save invoices. Provider errors return a generic retry response.

Transcription follows the current official [OpenAI speech-to-text guide](https://developers.openai.com/api/docs/guides/speech-to-text), which recommends `gpt-transcribe` for recorded speech and documents WebM uploads. Provider calls were not verified in this environment.

## `POST /api/voice/interpret`

Accepts JSON `{ "transcript": "..." }` (1â€“4,000 characters). Requires `OPENAI_INTERPRETATION_ENABLED=true` and the server-side `OPENAI_API_KEY`; model is configurable with `OPENAI_INTERPRETATION_MODEL` (default `gpt-4o-mini`). Returns `{ "proposal": { "intent", "customerName", "items", "customerCandidates", "customerMatch", "clarifications" }, "saved": false }`. Each item includes spoken name, quantity/unit (nullable when unclear), candidate products with their allowed units, and a unique exact product match when available. Customers/products are queried read-only. The route never inserts or updates invoices, customers, stock, or payments. Disabled/unconfigured returns 503, invalid input 400, unprocessable model output 422, and provider/database failure 502. The UI supports explicit product/customer/quantity/unit correction and transfers complete reviewed proposals to the editable POS draft editor; the user must explicitly choose Save draft. Draft confirmation remains blocked. OpenAI Structured Outputs enforces a strict JSON schema; see the official [Structured Outputs guide](https://developers.openai.com/api/docs/guides/structured-outputs).
# Product catalog

- `GET /api/units` â€” active unit choices.
- `GET /api/categories` â€” active categories (`?includeInactive=true` for management).
- `POST /api/categories` â€” create a category with `{ "name": "..." }`.
- `PATCH /api/categories/:id` â€” rename and/or deactivate a category; categories are not hard-deleted.
- `GET /api/products` â€” active products; optional `search`, `categoryId`, `includeInactive=true` filters.
- `POST /api/products` â€” create a product with base unit, decimal prices, optional SKU/barcode/category/brand/description/HSN/GST metadata, and optional product-specific unit conversions.
- `GET /api/products/:id`, `PUT /api/products/:id` â€” read or replace a product and its conversion list transactionally.
- `PATCH /api/products/:id/status` â€” activate/deactivate without deleting catalog history.

Prices, GST rates, and conversion quantities are validated server-side. Catalog endpoints do not create invoices or stock movements.

# Shop profile and inventory

- `GET /api/settings/shop` â€” returns the single shop profile plus `configured`; migration-created values are null until supplied.
- `PUT /api/settings/shop` â€” saves shop name/address/state/state code/PIN/GSTIN and `gstRegistrationType` (`regular` or `composition`). The server checks basic field shape and that a supplied GSTIN state prefix matches the supplied state code; this is not verification of the GSTIN, CA approval, tax treatment, or business facts. It does not set product rates or enable tax calculation.
- `GET /api/inventory?search=rice` â€” current on-hand quantity by active product base unit, derived from ledger movements, with reorder level and opening-record status.
- `GET /api/inventory/:productId/movements` â€” up to 200 latest movement snapshots.
- `POST /api/inventory/opening` â€” record one initial opening quantity for a product as `{ "productId": 1, "unitId": 2, "quantity": "5.000", "reason": "Verified physical count reference" }`; requires `Idempotency-Key`. Only allowed before any movement for that product.
- `POST /api/inventory/adjustments` â€” append a correction with `{ "productId": 1, "unitId": 2, "quantity": "1.000", "direction": "in", "reason": "Count variance reference" }`; requires `Idempotency-Key`. Outgoing adjustments lock the product row and reject a negative resulting balance.

Movement amounts are converted to product base units using configured product-specific factors and stored at six decimal places. API does not expose movement update/delete routes; corrections are additional reasoned entries. Purchase, sale, return and confirmed invoice movements are not integrated yet. Routes require authentication; opening balances are not pre-seeded. Owner/Admin and Manager roles may read inventory and record movements.

# POS draft endpoints

All routes require authentication. Owner/Admin and Manager roles can access all drafts; Cashiers can only access drafts they created. Legacy drafts remain unowned and are accessible to Owner/Admin and Manager. Random UUIDs are not a substitute for these ownership checks.

- `POST /api/invoices/drafts` â€” requires `Idempotency-Key` header (8â€“128 safe characters) and JSON `{ "customerName": "Optional customer", "items": [{ "productId": 1, "unitId": 2, "quantity": "2.500" }] }`. Existing customer can instead be selected using `customerId`. Validates active products and configured product-specific units; snapshots names, base price, HSN/GST metadata, and unit factor. Returns a server-calculated subtotal and `tax: null`, `total: null`; tax is not calculated.
- `GET /api/invoices/drafts?status=open` â€” returns the latest 50 drafts with status `open`, `confirmed`, or `cancelled` (default `open`) for local resume/review.
- `GET /api/invoices/drafts/:id` â€” returns current draft, item snapshots, version and confirmation blockers.
- `PUT /api/invoices/drafts/:id` â€” replaces customer/lines; requires `expectedVersion` to prevent stale overwrites. Only `open` drafts may change.
- `POST /api/invoices/drafts/:id/cancel` â€” marks an open draft cancelled; does not delete records or change invoice/stock data.
- `POST /api/invoices/drafts/:id/confirm` â€” currently always returns 409 with blockers and leaves the draft unchanged. Confirmation remains unavailable until verified GST rules, sale-linked inventory validation, and tax snapshots are implemented. No invoice is inserted.

Draft creation is idempotent for the same key and payload; a reused key with different content returns 409. Quantity/price subtotal calculation uses integer arithmetic and rounds line values to cents. The POS preview does not represent a tax-inclusive payable total.


