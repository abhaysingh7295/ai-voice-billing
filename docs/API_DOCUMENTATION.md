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

The API omits `POST /api/invoices`. Legacy invoices are read-only. POS drafts and local demo receipts use separate tables.

## `GET /api/voice/options`

An authenticated request returns `provider`, `language` and the `sarvam` availability flag. The local setup offers Sarvam only when enabled with a private server key.

## Voice configuration

`GET /api/voice/options` returns provider, language and revision for the POS. Owner/Admin only `GET /api/settings/voice` also returns models and key status (missing, saved or environment). Saved keys are never returned.

`PUT /api/settings/voice` requires Owner/Admin, the current revision, provider (local, openai, gemini or sarvam) and language. Optional `keys` maps cloud providers to replacement strings or null for removal. Omit unchanged entries. A cloud selection needs a configured key. A stale update returns 409. Success returns updated owner settings. Managed services transcribe only and the local parser handles proposals.

## `POST /api/voice/transcribe`

Send multipart `audio` (browser WAV, in memory, default maximum 10 MB) with `provider` and `revision` from `GET /api/voice/options`. The server rejects a conflicting provider, missing cloud selection or stale revision with 409. Refresh before recording again. Optional `language` accepts hi, en, hinglish or auto. Responses include transcript, model and provider. Cloud failures may include a fallback message with a local result. Typed commands remain available.

By default the route only transcribes. POS sends multipart review=true to request a locally matched proposal and saved=false in the same response. When the proposal is absent, use the separate interpret endpoint. Legacy opt-in interpretation remains separate. Neither route writes bills. Provider errors return a generic retry response.

The OpenAI transcription path was not verified in this environment.

## `POST /api/voice/interpret`

Send `{ "transcript": "1 litre mustard oil, 2 packets tea" }` (1–4,000 characters). Both providers return `proposal` and `saved: false`. The proposal includes intent, customer details, items, clarifications, candidate products with units and unique exact matches when available. All catalog and contact queries are read-only. Empty input returns 400 and excessive length returns 413.

Both providers use the same catalog matcher. `proposal.items` contains only unique exact matches against active products with active base units. `proposal.unmatchedItems` contains unknown, blank, partial or ambiguous names with their spoken quantities, units and any candidate choices. Clients reading the whole command must inspect both arrays. Each array retains the original relative order. Only `items` enters the draft. A matched product with an invalid unit still needs correction. A cashier can move a skipped candidate into the proposed items by choosing it explicitly. No matches means `items: []` and the client disables preparation.

With `VOICE_PROVIDER=local` the response includes `provider: "local"`. The parser uses whole unit words. It reads “leeta” as litres, suggests “packet tea” for a standalone “pekati” following a quantity and treats “4 chehr pekati” as one four-packet suggestion. These suggestions appear in `clarifications`. Repeats remain separate and missing products stay unresolved. The UI allows edits and removal, flags repeated product/unit pairs and requires review of flagged proposals. Reinterpretation replaces only the proposal. Preparing, saving and confirming are separate actions.

The local parser can also return `proposal.operation` as `set` or `remove`. Without an operation, append the selected items. A removal has null quantity and unit. A quantity change can omit the unit to retain the existing one. The client enforces a unique target on the editable bill and applies only after review. A partial product name, a collision between a name and an alias, or a truncated candidate list requires manual selection.

The optional OpenAI path uses `OPENAI_INTERPRETATION_ENABLED=true` and a private API key. Both modes reject invalid interpretations with 422. Disabled interpretation returns 503.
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

# Customers and suppliers

All routes require an authenticated session. Cashiers may search/read active customers and create customers for POS lookup; they cannot view inactive customer records or edit/deactivate customers. Supplier routes are limited to Owner/Admin and Manager. Records are deactivated rather than deleted. GSTIN shape validation does not verify registration or tax facts.

- `GET /api/customers?search=90000&includeInactive=true` — search by name, mobile, email or GSTIN; active records only by default.
- `POST /api/customers` — accepts `name` and optional `mobile`, `email`, `gstin`, `address`, and `notes`.
- `GET /api/customers/:id`, `PUT /api/customers/:id`, `PATCH /api/customers/:id/status` — read, replace contact details, or activate/deactivate.
- `GET /api/suppliers?search=90000&includeInactive=true` — search by name, contact, mobile, email or GSTIN.
- `POST /api/suppliers` — accepts `name` and optional contact, address, state/code, postal code, GSTIN and notes.
- `GET /api/suppliers/:id`, `PUT /api/suppliers/:id`, `PATCH /api/suppliers/:id/status` — read, replace contact details, or activate/deactivate.

Customer/supplier balances, ledgers, purchases, payment history and credit policy are not represented by these contact-record routes.

# Shop profile and inventory

- `GET /api/settings/shop` â€” returns the single shop profile plus `configured`; migration-created values are null until supplied.
- `PUT /api/settings/shop` â€” saves shop name/address/state/state code/PIN/GSTIN and `gstRegistrationType` (`regular` or `composition`). The server checks basic field shape and that a supplied GSTIN state prefix matches the supplied state code; this is not verification of the GSTIN, CA approval, tax treatment, or business facts. It does not set product rates or enable tax calculation.
- `GET /api/inventory?search=rice` â€” current on-hand quantity by active product base unit, derived from ledger movements, with reorder level and opening-record status.
- `GET /api/inventory/:productId/movements` â€” up to 200 latest movement snapshots.
- `POST /api/inventory/opening` â€” record one initial opening quantity for a product as `{ "productId": 1, "unitId": 2, "quantity": "5.000", "reason": "Verified physical count reference" }`; requires `Idempotency-Key`. Only allowed before any movement for that product.
- `POST /api/inventory/adjustments` â€” append a correction with `{ "productId": 1, "unitId": 2, "quantity": "1.000", "direction": "in", "reason": "Count variance reference" }`; requires `Idempotency-Key`. Outgoing adjustments lock the product row and reject a negative resulting balance.

Movements store six-decimal base quantities from product-specific conversions. Corrections use additional reasoned entries. Owner/Admin and Manager may view inventory and enter manual movements. Demo checkout can post `sale_out` for seeded products through the billing flow. Real sales, purchases and returns remain pending.

# POS draft endpoints

All routes require authentication. Owner/Admin and Manager roles can access all drafts; Cashiers can only access drafts they created. Legacy drafts remain unowned and are accessible to Owner/Admin and Manager. Random UUIDs are not a substitute for these ownership checks.

- `POST /api/invoices/drafts` requires an `Idempotency-Key` header (8–128 safe characters) and JSON `{ "customerName": "Optional customer", "items": [{ "productId": 1, "unitId": 2, "quantity": "2.500" }] }`. Use `customerId` instead of a name to select an active customer. The server validates products and units, snapshots prices, conversions and tax metadata, and returns the subtotal. Open drafts have null `tax` and `total`. Request a preview to see demo totals.
- `GET /api/invoices/drafts?status=open` â€” returns the latest 50 drafts with status `open`, `confirmed`, or `cancelled` (default `open`) for local resume/review.
- `GET /api/invoices/drafts/:id` returns the draft, snapshots, version and blockers. When demo mode is enabled, confirmed demo drafts also include `receipt`, `tax` and `total`. Use `?status=confirmed` on the list for history.
- `PUT /api/invoices/drafts/:id` â€” replaces customer/lines; requires `expectedVersion` to prevent stale overwrites. Only `open` drafts may change.
- `POST /api/invoices/drafts/:id/cancel` â€” marks an open draft cancelled; does not delete records or change invoice/stock data.
- `POST /api/invoices/drafts/:id/confirm` accepts only explicit local demo confirmations as described below. Requests for real invoice creation return 409 for accessible drafts.

Draft creation is idempotent for the same key and payload. Reuse with changed content returns 409. The server calculates line amounts with integer arithmetic rounded to paise.

## Local demo preview and confirmation

Set `DEMO_CHECKOUT_ENABLED=true` with migrations through 007 in development or test on a loopback `voice_ledger` or `voice_ledger_demo` database. Both routes use the normal draft permissions. Preview is read-only. With the switch off it returns 409.

- `POST /api/invoices/drafts/preview` takes the draft creation fields plus `supplyStateCode` for an unsaved cart, or `{ "draftId": "<uuid>", "expectedVersion": 1, "supplyStateCode": "27" }` to review saved data. Use `"27"` for Maharashtra and `"29"` for Karnataka. A fictional Maharashtra shop supplies both.
- Response fields are `bill` (line and bill amounts as decimal strings, taxable value, CGST, SGST, IGST, tax and total), `stock` (required and available base quantities per product), `blockers`, `confirmationReady` and `previewId`. Shortages still return totals. Only an eligible saved draft gets a preview ID. Products must carry the demo name, SKU, matching seeded opening movement, HSN and sample GST rate.
- `POST /api/invoices/drafts/:id/confirm` requires an `Idempotency-Key` header and `{ "confirmDemo": true, "expectedVersion": 1, "previewId": "<preview digest>", "supplyStateCode": "27", "paymentMethod": "demo-cash" }`. The server locks and rechecks the draft, pricing, tax, customer, units and combined stock before committing the receipt, one movement per line, draft status and audit event together.
- Success returns 201 with `{ "receipt": { ... }, "replayed": false }`. Retry identical requests with the same key to receive 200 and `replayed: true`. Invalid input returns 400, inaccessible drafts return 404, and conflicts such as insufficient stock, stale versions, changed prices, changed supply or key reuse with different data return 409. Refresh or save changes and review again.

## Isolated MySQL integration checks

Run `npm --prefix server run test:mysql` using the configured private database connection. The script creates a uniquely named temporary database in the `voice_ledger_it_<uuid>` namespace, applies the baseline schema and migrations, runs synthetic auth/POS/inventory HTTP checks, verifies that no final invoice is created, and removes only that generated database. It does not target `voice_ledger` or `voice_ledger_demo`. The test explicitly enables demo mode for its isolated app and checks non-demo rejection, duplicate lines, cashier access, stale previews, two checkouts for the same last unit, safe retries and the resulting stock and audit rows.

## Sales History and demo adjustments

These routes require an authenticated session, `DEMO_CHECKOUT_ENABLED=true` and migration 007. IDs are numeric `demo_sales.id` values. Owners and managers can access all demo bills and process adjustments. Cashiers can read and print bills from drafts they created. Unauthorized writes return 403 and inaccessible bills return 404.

- `GET /api/sales` returns `rows` with ID, bill number, customer, timestamp, IST date, line count, total, cumulative refunds, net and status. Managers and owners receive `periods` with today, week-to-date and month-to-date net totals. Cashiers receive null. The UI searches, filters, paginates and exports these summaries.
- `GET /api/sales/:id` returns the original snapshot with current status, net, revision, remaining quantities and reversal history. `GET /api/sales/:id/pdf` returns a PDF attachment with the receipt and adjustments.
- `POST /api/sales/:id/reversals/preview` is read-only. For a return send `{ "kind":"return", "reason":"Damaged packet", "expectedRevision":0, "items":[{"lineNumber":1,"quantity":"1.000","restock":false}] }`. Use each original line once per request. For a whole cancellation send `{ "kind":"cancel", "expectedRevision":0, "restockAll":true, "reason":"Cancelled before handover" }`. The response includes refund amount, tax split, net sale, items and resulting status.
- `POST /api/sales/:id/reversals` takes the same body with `"confirm":true` and an `Idempotency-Key` header of 8–128 safe characters. Success returns 201 with revision and `replayed:false`. An identical retry returns 200 and `replayed:true`. The server recalculates from the locked receipt. Invalid input returns 400. Stale revisions, excessive quantities, closed bills and conflicting retries return 409. Reasons of 1–240 characters are required. Only goods explicitly accepted back into saleable stock produce inventory movements.

## Voice aliases and demo purchases

Owners and managers have access. Cashiers receive 403. Aliases require migration 008. Purchases require migration 009 and the local demo checkout gate.

- `GET /api/inventory/:productId/aliases` returns an array of phrases. `PUT` on the same path accepts `{ "aliases": ["sample name"] }`. Supply up to 20 names of 100 characters each, or an empty list to clear them. An alias belonging to a different product returns 409 and preserves the previous list.
- `GET /api/purchases` returns `rows` and `more`. Supply `?before=<last-id>` to read an older page of up to 50 purchases. Each includes the received items, quantity remaining per line, reversal history, revision, net, due and credit.
- `POST /api/purchases/preview` accepts `supplierId`, `invoiceNumber`, `invoiceDate` (YYYY-MM-DD), `supplyStateCode` (27 or 29 as a string), optional `fees` and `paid`, plus 1–100 `items`. Each line requires `productId`, `unitId`, `quantity` and the tax-exclusive `rate` per selected unit. Optional `discount` is a flat line amount deducted before tax. Optional `batch` is a descriptive reference. Use active demo suppliers and seeded products only.
- `POST /api/purchases/:id/returns/preview` takes `kind`, `expectedRevision` and `reason`. For `return` supply `items` with original `lineNumber` and `quantity`. For `cancel` omit items. Cancellation requires no prior returns and reverses extra charges. Both actions require sufficient on-hand stock.
- Each preview returns `{ quote, review }` without writes. To confirm, POST the same input to `/api/purchases` or `/api/purchases/:id/returns` with `confirm: true`, the returned `review` and an `Idempotency-Key` header of 8–128 safe characters. Success returns 201 and `{ id, replayed: false }`. Exact retries return 200 and `replayed: true`. A stale review, conflicting retry, duplicate supplier invoice or over-return returns 409. No external payment or refund is issued.

## Express routing behavior

Feature URLs and successful payloads remain unchanged. Role checks use the same case and trailing-slash handling as Express. Malformed JSON returns 400 and oversized JSON returns 413. Unknown authenticated API routes return 404. These errors include an `error` string in a JSON body.

## Demo payments with migration 010

For split or electronic simulations send `paymentPlan` on draft preview and confirmation. Set `paymentMethod` to `demo-plan` on confirmation. The same reviewed plan must be sent both times. Omitting the plan preserves `demo-cash` checkout.

`{ "credit": false, "parts": [{ "method": "cash", "amount": "30.00" }, { "method": "upi", "amount": "70.00", "reference": "TEST" }] }`

Amounts are positive decimal strings with up to two decimal places. Up to five lines may use `cash`, `upi`, `card` or `bank`. Reference text is optional and limited to 80 characters. Only owners checking out an existing customer may explicitly set `credit: true` to leave a balance.

`POST /api/sales/:id/payments` accepts `{ "method": "bank", "amount": "10.00", "expectedDue": "33.00", "confirm": true }` and an `Idempotency-Key` header. Owner or manager only. New records return 201, exact retries 200 and stale balances or overpayments 409. No payment gateway is involved.

Sales list and detail expose `collected`, `due` and `refundedPayment`. The existing `refunded` field is the reversed merchandise value. Detail includes `payments` and `collectionCount`. Pass the latter as `expectedCollections` for reversal preview and confirmation. A change requires a new review. Reversals expose `balanceReduction` and `paymentRefund`.



For unnumbered product lists, the local interpreter can return proposal.namesOnly=true. Quantities and units remain null. Select a candidate explicitly for any skipped term before including it.

The local transcription response identifies the actual model, including vosk-model-small-hi-0.22 when installed. A true uncertain flag prompts the cashier to check the recording. A false flag does not guarantee accuracy.
