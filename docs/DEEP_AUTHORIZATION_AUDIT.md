# Deep Authorization and Data-Isolation Audit

**Date:** 2026-12-04  
**Environment:** Local MongoDB, isolated database `ims_deep_audit_20261204`, isolated test APIs on ports 5501–5503. No existing IMS or production database was used.

## Status and change gate

This report began as a static review before any code changes for this audit. Runtime authorization and business-logic probes have been run against isolated databases. One medium-severity payment replay issue was confirmed, documented, fixed, and regression-tested below. No production service or database was accessed.

## Initial static observations — resolved by runtime testing

### DEEP-01 — Multi-write checkout/payment flows require runtime validation

- **Preliminary severity:** Medium; runtime validation required
- **Code:** `ims-backend/src/controllers/ordersController.js` order creation; `ims-backend/src/controllers/paymentsController.js` manual/mock payment creation; shared delivery transition service.
- **Observation:** Order creation performs stock deduction, order, stock-movement, payment, and delivery writes as separate operations. Manual payments do not enforce uniqueness of provider transaction IDs. Payment confirmation uses an atomic order claim but records the payment separately.
- **Potential impact:** Client retries or concurrent requests might cause duplicate orders/transactions or an inconsistent order/payment record if a process fails between writes.
- **Runtime testing:** Concurrent mock-payment confirmation, stock contention, and duplicate manual payment transaction IDs were exercised. Repeated checkout semantics were not treated as a security finding because the API defines no idempotency-key contract.
- **Status:** No standalone checkout duplication vulnerability was confirmed without an idempotency contract. Concurrent online confirmations produced one paid payment; stock contention remained nonnegative. Manual transaction replay was confirmed separately as DEEP-03.

### DEEP-02 — Upload downloads are public static assets

- **Preliminary severity:** Low / informational unless private uploads are intended
- **Code:** `/uploads/*` static middleware is mounted outside authenticated API routes.
- **Observation:** A file URL is a bearer URL; possession of a valid path is sufficient to download the image without a session.
- **Potential impact:** Unauthorized access only if this upload feature stores private files. Current application use is public product/category imagery; no private-document upload use was identified.
- **Expected testing:** Upload an image using an admin test account, then request the URL anonymously and as customer/supplier. Confirm content type, headers, and path traversal behavior. Document intended public access separately from a vulnerability.
- **Status:** Public imagery behavior is intentional and is not reported as a vulnerability. The E2E suite confirmed anonymous image retrieval with `nosniff` and sandbox headers.

## Project and runtime safety

- Backend E2E suite passed against the isolated API after supplying its isolated seed-admin password. An earlier invocation used the suite's default password against the custom-password test database and failed at login; that was test configuration, not an application assertion.
- Seeded only the named audit database with test-only credentials and Pokhara demo records.
- Backend authorization structure has been mapped by route; per-endpoint runtime outcomes are recorded below.
- This is not a production assessment. Do not connect this procedure to production.

## Runtime-confirmed finding (recorded before remediation)

### DEEP-03 — Replayed manual payment transaction is counted twice

- **Severity:** Medium
- **Endpoint / role:** `POST /api/payments` — admin
- **Code at time of finding:** `ims-backend/src/controllers/paymentsController.js`, `createPayment` (atomic order balance claim followed by payment creation); `ims-backend/src/models/Payment.js` (no uniqueness constraint for non-empty transaction IDs).
- **Scenario:** On the isolated database, created a COD order with total NPR 850 and submitted the same admin payment request twice sequentially: amount NPR 425, method `cash`, transaction ID `AUDIT-SEQUENTIAL-REPLAY`.
- **Expected:** The replay should be rejected (409) or handled idempotently; there should be one payment record and the order should remain partially paid at NPR 425.
- **Actual:** Both requests returned 201; two paid payment records with the same method/transaction ID were stored; order `paidAmount` became NPR 850 and `paymentStatus` became `paid`.
- **Evidence:** HTTP repro on port 5502 against `ims_deep_audit_20261204`: `total=850`, `amount=425`, `first=201`, `second=201`, `paidAmount=850`, `paymentStatus=paid`.
- **Impact:** A repeated admin action or request retry can falsely settle an order using one real partial payment, causing inaccurate financial records and shipment/reconciliation decisions.
- **Status:** Fixed and regression-tested. A unique partial index on `(method, transactionId)` rejects non-empty duplicate transaction IDs. Duplicate-key conflicts return 409; the order balance is rolled back and payment status recalculated.

### DEEP-03 remediation verification

- **Regression:** `ims-backend/tests/e2e.js` submits the same transaction ID concurrently for two partial payments. It asserts exactly one 201 and one 409, one matching payment record, unchanged `paidAmount`, and `partial` status. It also confirms a failed mock attempt cannot reuse its transaction ID, while retry with a new transaction ID succeeds.
- **Implementation:** `ims-backend/src/models/Payment.js` adds the unique partial index; `ims-backend/src/controllers/paymentsController.js` handles duplicate-key conflicts and recalculates order status after rollback.
- **Verification:** `npm test` passed against a fresh isolated database, and the database reported the expected unique partial index. `npm run check`, frontend build, and both dependency audits passed.
- **Deployment note:** Existing installations must inspect/reconcile duplicate non-empty `(method, transactionId)` values before the unique index is built. A failed payment retry must use a new transaction ID. Requests without transaction IDs cannot be deduplicated by this constraint. No historical or production records were altered during this audit.

## Findings summary

- Confirmed vulnerabilities before remediation: **1** (Critical: 0, High: 0, Medium: 1, Low: 0).
- Fixed and regression-tested: **1**.
- Unresolved confirmed vulnerabilities: **0**.
- Informational design note: product/category uploads are publicly retrievable by design.
- This is evidence from the listed local tests, not a claim that the application is completely secure.

## Runtime test coverage and results

The pre-fix runtime probes used local MongoDB database `ims_deep_audit_20261204`; the post-fix regression suite used fresh local database `ims_deep_audit_regression_20261204`. Test-only accounts and API processes on ports 5502–5504 were used. No production service or database was contacted. The endpoint matrix ran as admin, customer, and supplier. For an allowed role, a 2xx or expected validation/workflow response was accepted; unauthorized roles were expected to receive 403. The final matrix completed with **76/76 checks passing** after restarting the isolated API to reset normal rate-limit counters.

### Endpoint-role matrix

Status tuples are `admin / customer / supplier`. A validation or workflow response for an allowed role is not a permission denial. `400` rows intentionally used an empty/invalid request body; valid business transitions were separately exercised by the existing E2E suite.

| Endpoint | Expected role access | Actual status tuple | Result / evidence |
|---|---|---:|---|
| `GET /api/auth/me` | all authenticated roles | 200 / 200 / 200 | Pass |
| `PATCH /api/auth/me` | all authenticated roles | 200 / 200 / 200 | Pass |
| `PUT /api/auth/me` | all authenticated roles | 200 / 200 / 200 | Pass |
| `GET /api/dashboard` | admin | 200 / 403 / 403 | Pass |
| `GET /api/categories` | all authenticated roles | 200 / 200 / 200 | Pass |
| `POST /api/categories` | admin | 400 / 403 / 403 | Pass; admin reached validation |
| `PATCH /api/categories/:id` | admin | 200 / 403 / 403 | Pass |
| `PUT /api/categories/:id` | admin | 200 / 403 / 403 | Pass |
| `DELETE /api/categories/:id` | admin | 409 / 403 / 403 | Pass; in-use category correctly not deleted |
| `GET /api/products` | all authenticated roles | 200 / 200 / 200 | Pass |
| `GET /api/products/:id` | all authenticated roles, supplier-scoped | 200 / 200 / 200 | Pass |
| `POST /api/products` | admin | 400 / 403 / 403 | Pass; admin reached validation |
| `PATCH /api/products/:id` | admin | 200 / 403 / 403 | Pass |
| `PUT /api/products/:id` | admin | 200 / 403 / 403 | Pass |
| `GET /api/inventory` | admin | 200 / 403 / 403 | Pass |
| `GET /api/inventory/movements` | admin | 200 / 403 / 403 | Pass |
| `GET /api/inventory/report` | admin | 200 / 403 / 403 | Pass |
| `POST /api/inventory/update-stock` | admin | 201 / 403 / 403 | Pass |
| `POST /api/inventory/adjustments` | admin | 201 / 403 / 403 | Pass |
| `GET /api/customers` | admin | 200 / 403 / 403 | Pass |
| `POST /api/customers` | admin | 201 / 403 / 403 | Pass |
| `PATCH /api/customers/:id` | admin | 404 / 403 / 403 | Pass; nonexistent target |
| `PUT /api/customers/:id` | admin | 404 / 403 / 403 | Pass; nonexistent target |
| `DELETE /api/customers/:id` | admin | 404 / 403 / 403 | Pass; nonexistent target |
| `GET /api/suppliers` | admin | 200 / 403 / 403 | Pass |
| `POST /api/suppliers` | admin | 201 / 403 / 403 | Pass |
| `PATCH /api/suppliers/:id` | admin | 404 / 403 / 403 | Pass; nonexistent target |
| `PUT /api/suppliers/:id` | admin | 404 / 403 / 403 | Pass; nonexistent target |
| `DELETE /api/suppliers/:id` | admin | 404 / 403 / 403 | Pass; nonexistent target |
| `GET /api/orders` | admin, customer-own, supplier-own-products | 200 / 200 / 200 | Pass |
| `POST /api/orders` | admin, customer | 400 / 201 / 403 | Pass; customer checkout succeeded |
| `GET /api/orders/:id/invoice` | admin, owning customer | 200 / 200 / 403 | Pass |
| `GET /api/orders/:id` | admin, owning customer, relevant supplier | 200 / 200 / 200 | Pass |
| `PATCH /api/orders/:id/status` | admin | 409 / 403 / 403 | Pass; invalid repeated delivered transition rejected |
| `GET /api/purchase-orders` | admin, supplier-own | 200 / 403 / 200 | Pass |
| `POST /api/purchase-orders` | admin | 201 / 403 / 403 | Pass |
| `PATCH /api/purchase-orders/:id/status` | admin, supplier-own | 400 / 403 / 400 | Pass; allowed roles reached validation |
| `GET /api/payments` | admin, customer-own | 200 / 200 / 403 | Pass |
| `POST /api/payments` | admin | 400 / 403 / 403 | Pass; duplicate-payment issue separately confirmed |
| `POST /api/payments/:orderId` | admin, owning customer | 400 / 400 / 403 | Pass; COD flow correctly rejected mock confirmation |
| `PATCH /api/payments/:id` | admin | 200 / 403 / 403 | Pass |
| `GET /api/deliveries` | admin, customer-own | 200 / 200 / 403 | Pass |
| `POST /api/deliveries` | admin | 400 / 403 / 403 | Pass; admin reached validation |
| `PATCH /api/deliveries/:id` | admin | 200 / 403 / 403 | Pass |
| `GET /api/feedback` | admin, customer-own | 200 / 200 / 403 | Pass |
| `GET /api/feedback/product-ratings` | admin | 200 / 403 / 403 | Pass |
| `POST /api/feedback` | customer | 403 / 400 / 403 | Pass; customer reached validation |
| `PATCH /api/feedback/:id` | admin, owning customer | 200 / 200 / 403 | Pass |
| `PUT /api/feedback/:id` | admin, owning customer | 200 / 200 / 403 | Pass |
| `GET /api/reports/sales` | admin | 200 / 403 / 403 | Pass |
| `GET /api/reports/purchases` | admin | 200 / 403 / 403 | Pass |
| `GET /api/reports/sales-vs-purchases` | admin | 200 / 403 / 403 | Pass |
| `GET /api/reports/top-products` | admin | 200 / 403 / 403 | Pass |
| `GET /api/reports/inventory` | admin | 200 / 403 / 403 | Pass |
| `GET /api/reports/customers` | admin | 200 / 403 / 403 | Pass |
| `GET /api/reports/:report/export` | admin | 200 / 403 / 403 | Pass; CSV export request |
| `GET /api/settings` | admin | 200 / 403 / 403 | Pass |
| `PUT /api/settings` | admin | 200 / 403 / 403 | Pass |
| `POST /api/uploads` | admin | 400 / 403 / 403 | Pass; admin reached upload validation |
| `GET /api/orders` — unauthenticated | authenticated role required | 401 | Pass |
| `GET /api/inventory` — unauthenticated | authenticated role required | 401 | Pass |
| `POST /api/auth/login` — NoSQL object in email | string validation; expect 400 | 400 | Pass |
| `POST /api/orders` — NoSQL object in product ID | input validation; expect 400 | 400 | Pass |

### Cross-account, injection, and data-isolation probes

| Endpoint / role | Scenario and expected result | Actual result | Result |
|---|---|---|---|
| `GET /api/orders/:id` — other customer | Read another customer's order; expect 404 | 404 | Pass |
| `GET /api/orders/:id/invoice` — other customer | Read another customer's invoice; expect 404 | 404 | Pass |
| `GET /api/orders/:id` — unrelated supplier | Read order with no supplier-owned product; expect 404 | 404 | Pass |
| `GET /api/products/:id` — unrelated supplier | Read another supplier's product; expect 404 | 404 | Pass |
| `GET /api/purchase-orders` — unrelated supplier | Query another supplier's data; expect own scope only | 200, empty own-scope result | Pass |
| `GET /api/payments?order=:otherOrder` — other customer | Read another customer's payments; expect empty own scope | 200, empty result | Pass |
| `GET /api/deliveries?order=:otherOrder` — other customer | Attempt to select another customer's delivery; expect own scope only | 200; no delivery for target order | Pass |
| `PATCH /api/feedback/:id` — other customer | Modify another customer's feedback; expect 404 | 404 | Pass |
| `PATCH /api/purchase-orders/:id/status` — unrelated supplier | Accept another supplier's request; expect 404 | 404 | Pass |
| `POST /api/payments/:orderId` — other customer | Confirm another customer's payment; expect 404 | 404 | Pass |
| `GET /api/orders?customer=:otherCustomer` — other customer | Attempt cross-customer list filter; expect own scope only | 200; 0 shared order IDs | Pass |
| `GET /api/products?supplier=:otherSupplier` — supplier | Attempt to override own product scope; expect own scope only | 200; every returned product belongs to requester | Pass |
| `GET /api/orders?status[$ne]=x` — customer | NoSQL query operator; expect 400 | 400 | Pass |
| `GET /api/products?field.name=x` — customer | Dotted query key; expect 400 | 400 | Pass |
| `GET /api/products?$where=true` — supplier | Dollar-prefixed query key; expect 400 | 400 | Pass |
| `PATCH /api/auth/me` — customer | Assign `role=admin`, `isActive=false`, future password timestamp; expect ignored/rejected | 200; role remained customer and active remained true | Pass |
| `GET /api/orders` — supplier | Verify only own product lines and redact customer email/phone/address and notes | One own line; all four fields absent | Pass |

### Business-logic and race probes

| Endpoint / role | Scenario and expected result | Actual result | Result |
|---|---|---|---|
| `POST /api/payments/:orderId` — customer, 10 concurrent identical confirmations | One paid payment maximum | 1 response 201, 9 responses 200; one paid payment record | Pass |
| `POST /api/inventory/update-stock` — admin, two concurrent removals from stock 1 | No negative stock; one removal rejected | 201 and 409; final stock 0 | Pass |
| `POST /api/payments` — admin, same transaction replay | Second request rejected/idempotent; one payment only | 201 and 201; duplicate records; one NPR 425 payment counted twice, setting an NPR 850 order to paid | **Fail — DEEP-03** |
| `POST /api/payments` — admin, same transaction replay after fix | One 201 and one 409; one payment and only NPR 425 paid | Asserted by E2E regression; suite passed | Pass |

### Remaining coverage limits

- Upload type spoofing, rejected-file cleanup, anonymous public image retrieval, `nosniff`, and sandbox headers are covered by the existing E2E suite. Product/category images are intended to be public.
- JWT altered-signature, expired-token rejection, password-change invalidation, and role mass-assignment attempts are covered by the existing E2E suite. Tenant/branch isolation is not applicable: no tenant or branch model exists.
- There is no refund API or refund workflow to exercise. GraphQL, WebSockets, and webhooks are not present in the inspected route set.
- Parallel identical checkout requests were not assigned an idempotency expectation because no checkout idempotency contract exists; stock depletion under contention was tested separately.
- The first reused-server matrix attempt hit the configured write limiter and was discarded; after restarting the isolated processes, the final authorization matrix passed 76/76.
