# Next tasks (prioritized)

1. **Enter verified shop profile and opening counts** - Owner/CA supplies actual legal/shop name, address, GSTIN, state/code, registration type, approved tax treatment, product HSN/GST data, and a dated physical count for each product. Do not invent missing facts.
2. **Finish and validate auth/security foundation** - Migration 004 is applied locally. Self-service password change and Owner/Admin temporary-password reset now verify/authorize appropriately, revoke relevant sessions, and audit each change transactionally. Remaining: complete database-backed role/session/draft-isolation checks, validate bootstrap, password and revocation flows in the browser, consider email recovery/forced-change policy, and make other mutation/auth audit writes durable before production. Create the first owner using the private setup token and owner-supplied name/email/password.
3. **Connect inventory and tax to POS confirmation** - Verify tax classification/place of supply, calculate and snapshot GST, lock/revalidate stock, and create sale movements in the same idempotent transaction as invoice creation.
4. **Exercise voice and POS flows safely** - Add database-backed integration/browser coverage for Hindi/Hinglish, ambiguity, null quantity/unit, stale edits, duplicate idempotency, insufficient stock, GST scenarios, refusal/provider failure, and no unauthorized writes. Do not enable billable provider calls without explicit approval.
5. **Connect voice proposals to POS drafts** - Implemented review-to-editor path with product/customer/unit selection, quantity correction, and explicit draft save; unresolved details cannot transfer. Remaining: browser/database coverage for authorization, stale catalog entries, and idempotent draft creation; provider-backed flow remains unverified and disabled by default.
6. **Expand automated tests** - Cover authentication/bootstrap/session revocation, roles and draft isolation, audit failures, invoice/stock transactions, monetary calculations, and voice failures; do not make provider calls or real invoice writes in tests.
7. **Implement payment flows** after the shop's verified payment and credit-sale policies are available.
8. **Add receipts/PDF, reports, backup, and production deployment** after core transactional behavior and security are validated.


