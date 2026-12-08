# Security review

This review records the hardening changes and the regression cases in `ims-backend/tests/e2e.js`.

## Fixes

1. **Order pricing and bounds:** customers see public selling and campaign prices, but order creation accepts product/variant IDs and quantities only. The server resolves active variants, calculates the current campaign price, and ignores client price fields. Customer-submitted discounts and taxes are ignored; only admins can apply discounts and the discount cannot exceed the subtotal. Tax is currently zero because no tax policy/rate is configured. Orders are limited to 50 lines and 50 units per product variant, including duplicate lines combined.
2. **Payment authorization and integrity:** manual payment creation is admin-only. Cancelled orders cannot receive manual or mock payments. Overpayment checks include both `paid` and `completed` records and use an atomic order balance update; online confirmation uses an atomic payment-state claim to avoid duplicate successful confirmations. Mock payments are development-only and are forcibly disabled in production, regardless of `ALLOW_MOCK_PAYMENTS`.
3. **Product confidentiality:** public product projections omit cost prices and exact stock counts, and exclude inactive products and variants. Public availability uses coarse stock labels. Non-admin authenticated product projections omit cost price.
4. **Order privacy:** customer order lists, details, and invoices are restricted to the authenticated owner; admin access is separately role-guarded.
5. **Stock purchase controls:** receiving inventory is admin-only through stock movements; optional unit cost is accepted only for purchases and purchase reporting is derived from those movements.
6. **Image uploads:** uploaded content is checked against JPEG, PNG, GIF, or WEBP signatures; the extension is derived from verified bytes, not the client filename. Rejected files are removed. Static uploads use `nosniff` and a sandboxed restrictive CSP. Product/category image URLs accept only `/uploads/` or `https://`.
7. **Authentication:** changing email or password requires the current password. Password changes update `passwordChangedAt`; every protected JWT must also carry a valid token-version (`tv`) claim matching the user's current version, so legacy or revoked tokens are rejected. JWT signing/verification is pinned to HS256. Startup rejects missing, short, or example-placeholder secrets. Unknown-user login performs a dummy bcrypt comparison; login failures remain generic and duplicate registrations remain 409 responses.
8. **Query safety:** a global pre-route middleware rejects object/nested query values, dotted keys, and keys beginning with `$`. Brand, status, and stock-status filters are checked against allowed values.
9. **Delivery transitions:** order and delivery completion share one transition function; only shipped orders can be delivered, cancelled orders are rejected, and COD is marked paid by the shared completion logic.
10. **Runtime protections:** production 500 responses contain only `Internal server error`, with details logged server-side. Production request logs use Morgan `combined`. `TRUST_PROXY` controls Express proxy trust. Credentialed CORS rejects `CLIENT_ORIGIN=*`. `/api` has a general rate limit and write methods have a stricter limit.
11. **Seed safety:** production seeding requires `ALLOW_SEED=true` and an explicit admin password; it rejects the public development default and resets an existing admin's password to the configured production value. The example admin password is blank, and the login screen displays demo credentials only in Vite development mode. Customer demo passwords come from `SEED_DEMO_PASSWORD` or a generated random value. The seed never prints account passwords; rerunning the seed resets those demo account passwords.
12. **Feedback:** customers can edit only pending feedback; edits keep it pending. Moderated feedback cannot be edited by its author.
13. **CSV and cleanup:** the duplicate inventory report date helper and unused upload-controller imports were removed. CSV formula neutralization covers leading tab, carriage return, newline, `=`, `+`, `-`, and `@`.
14. **Dependencies:** React Router was upgraded to the patched 7.x release; backend audit fixes updated the vulnerable minimatch/nodemon dependency chain.
15. **Regression coverage:** the E2E suite verifies the above permissions, boundaries, redactions, configuration rules, transitions, upload handling, and CSV edge cases, in addition to the checkout-to-report workflow.
16. **Customer returns and refunds:** return requests require a delivered order owned by the customer and cannot exceed the remaining returnable quantity for an item. Admin refund attempts atomically claim the return, use a unique return-linked payment ledger record, reduce the order's paid balance, and reject additional payments after a refund. This is internal bookkeeping only; no payment provider is contacted.

## Dependency audit

`npm audit` was run in both `ims-backend` and `ims-frontend`. After the dependency updates, both audits report zero vulnerabilities, including zero high or critical findings.

## Known limitations

- JWTs are stored in browser `localStorage`; HttpOnly cookie authentication is not implemented.
- Online payments are mocked and do not contact a payment provider.
- Images use local filesystem storage and require production backups or migration to object storage.
- The server-side tax calculation is zero until the store configures an applicable tax policy.
