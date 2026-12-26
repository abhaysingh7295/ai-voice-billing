# Next tasks (prioritized)

Before further login checks, verify `/api/health` reports a connected database. Local Owner/Admin login and settings access passed on 2026-12-21.

1. **Enter verified shop profile and opening counts** - Importer is ready via `npm --prefix server run db:seed:business`; the owner must complete ignored `server/business-data.seed.json` from verified source records. Required inputs include legal/display name, full address/state/code, GST registration status/details, actual product SKU/name/category/prices/tax-inclusive policy/base unit/reorder level, and (if entering stock) a dated physical count with unit and counter. HSN/GST fields may stay null until the owner/CA verifies them. Do not invent missing facts.
2. **Finish and validate auth/security foundation** - Migration 004 is applied locally. Self-service password change, Owner/Admin temporary-password reset, account creation, role changes, activation/deactivation, bootstrap, successful login, and logout now place their audit records in the same transaction as their account/session changes. Mocked route coverage includes commit ordering and audit-failure rollback for bootstrap, login/logout, account creation, and Owner/Admin temporary-password reset. Mocked coverage also exercises revoked/expired session rejection, self-service revocation while preserving the current session, cashier role restrictions, and cashier draft ownership. Rejected bootstrap/login events are awaited and audit failures surface as server errors. Remaining: browser/database-backed bootstrap, password, and revocation validation requires an owner test account/session; decide whether email recovery or forced-change policy is needed. The configured database already has an Owner/Admin; use the private setup token only for an empty installation.
3. **Prepare real invoice confirmation** - Local demo checkout is available. Obtain approved classification, rounding, effective-date and place-of-supply cases before implementing real GST, invoice numbering and snapshots, payment records and stock posting for actual products. Keep the demo tables and fixture rules separate.
4. **Measure Hindi checkout on the real microphone** with Hindi, English and Hinglish. Synthetic English audio and typed commands passed. Compare both local passes against real shop speech and background noise. Test OpenAI, Gemini and Sarvam with non-sensitive audio only after configuring and approving provider use.
5. **Check voice edits under changing conditions**. Verify catalog deactivation, duplicate lines, alias conflicts and permission changes during review. Confirm saved draft identity and customer selection across manual and voice edits.
6. **Expand automated tests** for sale audit failures, browser purchase confirmation and return printing in an isolated database. The temporary suite already covers purchase rollback, concurrent returns, cancellation, retries, stock limits and aliases.
7. **Implement payment flows** after the shop's verified payment and credit-sale policies are available.
8. **Check hardware and reporting** - Demo PDF receipts, browser printing, CSV, history and simulated refunds are available. Next verify the actual printer and paper size, add reversal audit rollback tests, and obtain the shop’s real invoice, credit note and refund policies. Consider server pagination for larger datasets.

## Continuation update (2026-12-18)

The temporary database suite covers bootstrap/login, account creation, password change/reset, revocation, logout, draft editing and cancellation, cashier isolation, inventory, audit and demo confirmation. Two competing checkouts for the final unit result in one receipt, one stock movement and one confirmation audit. Legacy invoice count remains zero.

The initial local main-database demo seed installed five labelled synthetic products, seven opening/adjustment movements, three demo accounts, two demo customers, two suppliers and two drafts. The drafts have since been confirmed. To repeat a scenario, create a new draft with an available demo product. The seed preserves existing receipts, sales and edits. Keep the separate real business importer unused until verified shop, catalog and count data are supplied.

POS demo verification is available now. Check low or zero stock in **POS Billing**, switch the sample destination between Maharashtra and Karnataka and review the GST breakdown. Only **Confirm demo bill** posts a demo sale. A saved draft alone leaves the ledger unchanged.

Task 4 still needs real Hindi/Hinglish microphone samples and approved GST scenarios. Task 1, tax-confirmation work in task 3, payments in task 7, and receipt/deployment choices in task 8 need owner/CA facts or policy. Keep shop profile, opening counts, tax rates, payments and production settings unset until verified inputs arrive.

Owners and managers now have inventory history, pronunciation aliases, sample supplier invoices and purchase reversals. Next add verified supplier accounting, payment history, batch balances and expiry tracking when the business policies are supplied.

The remaining production scope includes dashboard analytics, barcode workflows, bulk import/export, price history, real purchases and returns, credit notes, payments and reconciliation, expenses, ledger exports, tax invoices, thermal printing, backups and deployment.

## After the 2026-12-19 refactor

Use the purchase service and transaction tests as examples for payment and ledger work. Define how partial payments, reversals and credit balances should be recorded before enabling real payments. Extend browser regression coverage to saved drafts, purchase confirmations and returns in an isolated environment. Move remaining feature-specific request handling to shared helpers as those features change.

## Workspace maintenance

Keep shared development commands in npm scripts. Add voice regression cases to the existing tests and avoid duplicate machine-specific probes. The cleanup did not change the pending payment and ledger work.

## After demo payment management

Next build a customer ledger across invoices using linked customer IDs, starting with outstanding bills and collection history. Follow with supplier settlements and a consolidated supplier ledger. Verify payment receipts in a browser and on target hardware. Real credit limits, gateway integration and provider reconciliation still need business decisions.



Test the mustard oil, Toor Dal, rice and repeated dal example with actual microphone audio. Compare the transcript with the typed-command result before changing catalog aliases.

Before launching another local server, check http://127.0.0.1:5173/api/health and reuse the running workspace if healthy.

Check name-only recognition under shop noise and measure catalog lookup time with the full shop inventory.

Compare actual cashier speech at normal counter noise in Hindi mode with the synthetic baseline. Measure product, quantity and unit errors, omissions and review time before deployment.

Test noisy multi-item Hindi speech for omissions between atta and coconut oil. Compare transcript and catalog matches separately.
