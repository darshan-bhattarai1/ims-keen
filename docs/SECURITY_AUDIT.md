# IMS Security Audit and Test Report

**Assessment date:** 2026-12-04  
**Scope:** Local source tree, backend/frontend dependencies, and local development/test services. No production service was contacted.

## Executive summary

One high-severity, configuration-dependent payment-integrity issue was found and fixed. When production explicitly enabled `ALLOW_MOCK_PAYMENTS`, an authenticated customer could self-confirm an online order as paid without evidence of provider settlement. Mock payment confirmation is now always disabled when `NODE_ENV=production`; setting `ALLOW_MOCK_PAYMENTS=true` cannot override this. Production online payments require a real provider integration with server-side verification, which this project does not currently have.

| Severity | Found in this audit | Fixed | Remaining |
|---|---:|---:|---:|
| Critical | 0 | 0 | 0 |
| High | 1 | 1 | 0 |
| Medium | 0 | 0 | 0 |
| Low | 0 | 0 | 0 |
| Informational / deployment risks | 4 | N/A | 4 |

This is not a guarantee that the application is free of vulnerabilities.

## Project architecture and scope

- **Backend:** CommonJS Node.js/Express REST API; Mongoose models for users, products, categories, embedded order items, payments, deliveries, stock movements, purchase orders, feedback, and settings. Resource controllers/routes, middleware, services, validation, and utilities are under `ims-backend/src/`.
- **Frontend:** React/Vite SPA with React Router, Axios, role-aware screens, shared components, and JWT authentication state under `ims-frontend/src/`.
- **Authentication and roles:** Bearer JWT with HS256; roles are admin, customer, and supplier. UI route guards are backed by API authorization middleware.
- **Database isolation:** No tenant, branch, or warehouse-level multi-tenancy was found. Supplier and customer ownership filters are used where applicable.
- **API surface:** REST only. No GraphQL, WebSockets, server-sent events, OAuth/OIDC, password-reset, email-verification, MFA, or real payment-provider integration was found. See [API.md](./API.md) for the endpoint reference.
- **Configuration:** MongoDB URI and JWT secret are read from environment variables; startup checks required values and JWT secret strength. Upload directory, CORS origin, proxy trust, rate limits, seed behavior, and mock-payment policy are configurable.
- **Prior finding rechecked:** Production seeding rejects the public demo password and rotates existing admin accounts still using it; the login UI only displays demo credentials in development.

### Areas inspected

The source inventory included backend controllers, route modules, Mongoose models, middleware, services, request schemas, database configuration, seed/startup files, and E2E tests; frontend route composition, auth state, API client, application screens, and shared UI; root/backend/frontend package manifests and lockfiles; environment examples; README and API/security documentation.

## Finding

### AUD-01 — Client-confirmed mock payment could mark production orders paid

- **Severity:** High (conditional on production setting `ALLOW_MOCK_PAYMENTS=true`)
- **Affected endpoint:** `POST /api/payments/:orderId`
- **Affected code:** `ims-backend/src/controllers/paymentsController.js`, `confirmPayment` and `mockPaymentsAllowed`
- **Status:** Fixed and regression-tested

**Evidence and impact:** Before the fix, the endpoint treated a successful request as a successful mock transaction and atomically set the order to paid. It did not verify a payment-provider transaction or settlement. An authenticated customer could therefore claim a mock payment succeeded and receive the application’s paid status without a real payment.

**Remediation applied:** Mock confirmation is now allowed only outside production. `NODE_ENV=production` always disables it, even when `ALLOW_MOCK_PAYMENTS=true`. Updated environment guidance, README, API reference, and security notes to state that mock payments are development-only.

**Regression test:** The production E2E server is deliberately started with `ALLOW_MOCK_PAYMENTS=true`; a customer payment confirmation is expected to return HTTP 403. The development E2E flow still confirms a mock payment successfully.

## Other security controls verified by code review and existing tests

- **Authentication:** HS256 is pinned; passwords are bcrypt-hashed; password/email changes require current password; password changes invalidate older tokens; production seed refuses the public development admin password and rotates existing admins using it.
- **Authorization and data isolation:** Role checks are enforced at API routes; customers are restricted to their own records; supplier products/orders/purchase requests are scoped and supplier-visible customer/payment data is redacted.
- **Input and query handling:** Request schemas validate write bodies; query sanitizer rejects nested/object values, `$` keys, and dotted keys; applicable enum filters are validated.
- **Payment/order integrity:** Customer discounts/taxes are ignored, order quantities are bounded, stock changes are checked, payment creation is role-restricted, duplicate paid confirmation is guarded atomically, and cancelled orders reject payment.
- **Uploads:** Image signatures are checked, names/extensions are server-generated, rejected files are removed, image URL inputs are constrained, and static upload responses use restrictive headers.
- **HTTP/API:** Helmet, CORS origin restrictions, JSON body limits, general/write rate limiting, configurable proxy trust, and generic production 500 responses are configured.
- **Output handling:** React uses escaped text rendering; invoice fields are HTML-escaped; CSV values are protected against formula injection.
- **Dependency status:** Backend and frontend `npm audit` each reported zero vulnerabilities at the time of this assessment.

## Test results

| Check | Result | Notes |
|---|---|---|
| Backend E2E/security suite | **Passed** | Run against an isolated local API process and local MongoDB test/demo database. Includes registration/login, order/stock flow, payment behavior, delivery/COD, feedback, reports, purchases, supplier privacy, query sanitization, seed policy, uploads, rate limits, and production configuration. |
| Production mock-payment regression | **Passed** | Explicit `ALLOW_MOCK_PAYMENTS=true` still yields 403 for mock confirmation in production. |
| Frontend production build | **Passed** | `npm --prefix ims-frontend run build` |
| Browser smoke check | **Passed** | Landing, login, and registration loaded at 390px and 1440px with no horizontal overflow or browser console/page errors. This was not a full authenticated UI walkthrough. |
| Backend dependency audit | **Passed** | `npm --prefix ims-backend audit`: zero vulnerabilities |
| Frontend dependency audit | **Passed** | `npm --prefix ims-frontend audit`: zero vulnerabilities |
| Backend syntax check | **Passed** | `npm --prefix ims-backend run check` |
| Uncontrolled load/DoS testing | **Not run** | Deliberately excluded; rate-limit configuration was checked through existing bounded tests. |
| Production deployment/TLS review | **Not tested** | No production environment was contacted; see remaining verification below. |

An initial E2E invocation against the already-running development API received HTTP 429 because its write limiter had been consumed. The suite was rerun against a separate local API process and passed; this was an environment rate limit, not a failing application assertion.

## Informational risks and items requiring deployment verification

1. **Browser token storage:** JWTs are held in `localStorage`; successful XSS could expose an active bearer token. No direct unsafe HTML rendering sink was identified during this review. Consider secure, HttpOnly, SameSite cookies and a CSRF strategy for a production deployment.
2. **No production online payments:** Mock confirmation is disabled in production, and no provider integration exists. Do not represent an order as paid until a server-verified provider callback or API confirms settlement.
3. **Transport and proxy:** Verify HTTPS termination and set `TRUST_PROXY` only to match the trusted deployment topology.
4. **Deployment configuration:** Confirm `NODE_ENV=production`, an exact `CLIENT_ORIGIN`, a strong unique `JWT_SECRET`, restricted MongoDB credentials/network access, and an `UPLOAD_DIR` dedicated to public image files. These deployment properties cannot be verified from local source.

## Test coverage limitations

- The project has a plain Node `fetch` E2E suite rather than separate unit, component, or browser automation suites. No new test framework was installed.
- The E2E suite exercises the major API workflows, but it does not exhaustively test every UI screen, every invalid field combination, browser-specific behavior, or concurrent multi-process race conditions.
- No dynamic vulnerability scanner, external penetration test, production infrastructure scan, MongoDB authorization review, or third-party secret-scanning service was run.
- No password-reset/MFA/session-revocation flow exists to test; these are absent features, not tested controls.
