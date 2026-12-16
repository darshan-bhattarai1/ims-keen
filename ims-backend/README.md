# NK Gupta Stores API

CommonJS Node.js/Express API using MongoDB, Mongoose, JWT, Zod validation, Helmet, and per-resource controllers/routes. Amounts are NPR. See the [root README](../README.md) for all setup steps and demo credentials; the full request/response reference is [docs/API.md](../docs/API.md).

## Local setup

1. Use Node.js 20+ and start MongoDB.
2. Copy `.env.example` to `.env`; configure `MONGODB_URI`, a `JWT_SECRET` of at least 32 characters, and `CLIENT_ORIGIN`. For Google customer sign-in, configure `GOOGLE_CLIENT_ID`, `GOOGLE_CLIENT_SECRET`, and the exact `GOOGLE_CALLBACK_URL` registered in Google Cloud. Locally, use `http://localhost:5180/api/auth/google/callback`; Vite proxies that callback to the API. Set `FIREBASE_PROJECT_ID` to enable Firebase customer verification. The API refuses to start without the required database/JWT settings or if the JWT secret is the example placeholder.
3. Run `npm install`, `npm run seed`, then `npm run dev`. The API listens on port `5055`.
4. Check `GET /api/health`.

## Gemini API smoke test

The backend includes the official `@google/genai` SDK. Create a key at [Google AI Studio](https://aistudio.google.com/apikey), then set `GEMINI_API_KEY` in the ignored `ims-backend/.env` file or the shell environment. Run `npm run gemini:test` from `ims-backend` to make a one-turn Interactions API request using `gemini-4-hydrogen`; optionally set `GEMINI_MODEL` to another supported model. The smoke test does not store the interaction. Keep the key server-side and never add it to frontend environment variables.

## Vercel deployment

Set the Vercel project root directory to `ims-backend`. Vercel's Express entrypoint is `src/app.js`; it connects to MongoDB when health or data routes are called and reuses the connection within a warm function instance. Configure `MONGODB_URI`, a strong `JWT_SECRET`, `NODE_ENV=production`, and the exact frontend origin in `CLIENT_ORIGIN` as Vercel environment variables. `/api/health` checks MongoDB connectivity.

For the current production storefront, set the frontend Vercel project's `VITE_API_URL` to `https://nk-gupta-stores-api.vercel.app/api`. In the backend Vercel project, set `CLIENT_ORIGIN=https://nk-gupta-stores.vercel.app` and `GOOGLE_CALLBACK_URL=https://nk-gupta-stores.vercel.app/api/auth/google/callback`. The storefront proxies `/api/auth/*` to the backend so OAuth session cookies stay first-party in mobile browsers. Register this exact callback URL in Google Cloud and redeploy after changing environment variables.

When `VERCEL=1`, uploaded images are stored in Vercel Blob so image URLs remain available across deployments and function instances. Create a public Blob store and configure its `BLOB_READ_WRITE_TOKEN` in the backend Vercel project before enabling uploads. `/tmp/uploads` is used only to stage and validate incoming files; if the token is missing, uploads fail with a clear 503 response. Local development continues to store images in `ims-backend/uploads`.

Google signup/sign-in uses Passport.js with `passport-google-oauth20` and Google's OAuth 2.0 authorization-code flow. The browser starts at `GET /api/auth/google`; Google returns to `GOOGLE_CALLBACK_URL`. Register that exact callback URL as an authorized redirect URI for a Google Cloud Web application OAuth client. Locally, Vite proxies `/api/auth/*` through the frontend origin. In production, Vercel proxies `/api/auth/*` through the storefront origin so the browser keeps the OAuth session cookie first-party, including on mobile Safari. Set `GOOGLE_CLIENT_ID` and `GOOGLE_CLIENT_SECRET` in the backend Vercel environment; keep the client secret only there. Passport uses session-bound OAuth state and PKCE; short-lived sessions are stored in MongoDB. After Google verifies the customer, the API completes a one-time session exchange and issues the application's JWT. Google can create or link customer accounts only; it cannot create or sign in as an administrator. The frontend shows the customer Google button without needing the Google client secret or a Google SDK.

Customer accounts require email verification before accessing protected account and order actions. Phone verification is optional for customers. Add the Firebase web app's `VITE_FIREBASE_API_KEY`, `VITE_FIREBASE_AUTH_DOMAIN`, `VITE_FIREBASE_PROJECT_ID`, and `VITE_FIREBASE_APP_ID` to the frontend environment, and set the matching `FIREBASE_PROJECT_ID` in the backend. The frontend uses Firebase's hosted JavaScript SDK; the backend verifies Firebase ID tokens against Google's signing certificates and the configured project. No Firebase service-account key is needed. In Firebase Authentication, enable Email/Password sign-in, configure the email verification template, and authorize the frontend domains (including localhost for local development). Phone sign-in remains available for administrators when enabled. Google sign-in already requires Google's verified-email claim and does not prompt for a second email verification.

Public registration creates customer accounts. Applicants may include a reason to request administrator access; requests do not grant access automatically and require approval by the configured super administrator. Set `SUPER_ADMIN_EMAIL` to the email address of the trusted administrator (it defaults to `SEED_ADMIN_EMAIL`, then `admin@example.com`). Only that account can review requests, see the administrator activity history, and remove administrator access. The identity of the approver and internal review notes are not exposed to the approved administrator. Approved users sign in at `/admin/login`; removing access demotes the account to a customer and invalidates existing sessions. Users cannot self-assign administrator or super-administrator access. Password recovery calls `POST /api/auth/password-reset/check` (rate-limited to 10 attempts per five minutes), which returns a uniform response regardless of whether an account exists so emails and roles cannot be enumerated. Customers can request a password reset from customer sign-in. Administrators can use **Forgot password?** on `/admin/login`; this requires a verified Firebase Email/Password user provisioned for the same email address as the administrator account. Firebase sends the reset email. After a successful Firebase sign-in, `POST /api/auth/firebase/login` requires a recent verified Firebase ID token (`auth_time` within 5 minutes) and the submitted password. The backend independently verifies that password with Firebase Identity Toolkit and requires its Firebase UID and email to match the ID token before synchronizing the API password; it never trusts the submitted password by itself. Copy the Firebase web app's `VITE_FIREBASE_API_KEY` value into backend `FIREBASE_WEB_API_KEY` for this verification. The verified Firebase UID is also bound to the account. Set `REQUIRE_CUSTOMER_VERIFICATION=true` in production to enforce email verification on customer order/account write endpoints.

Administrators can also sign in by phone OTP. Set `SEED_ADMIN_PHONE` to the developer-assigned phone in E.164 format (for example `+9779800000000`), run the seed to assign it to the admin, and enable Phone sign-in in Firebase Authentication. The backend accepts the SMS-verified phone only when it matches exactly one active administrator; phone sign-in cannot create or promote accounts.

Seeded administrator: `admin@example.com` / `Admin123!` in development. Set `SEED_ADMIN_EMAIL` and `SEED_ADMIN_PASSWORD` to customize it. Set `SUPER_ADMIN_EMAIL` to the trusted administrator who approves access requests. Set `SEED_DEMO_PASSWORD` to choose the shared demo-customer password, otherwise the seed generates a random password. The seed never prints account passwords. Production seeding requires `ALLOW_SEED=true` and an explicit `SEED_ADMIN_PASSWORD`.

Legacy products can be migrated to a single default variant with `npm run migrate:variants`. This is a standalone, explicit database migration; it is never run by API startup or seeding. Back up the database before running it.

Legacy customer profile fields and obsolete product pricing fields can be removed with `npm run migrate:b2c`. This is a standalone, explicit database migration; it is never run by API startup or seeding. Back up the database before running it.

Public catalog products expose selling prices, campaign prices, variant IDs, labels, attributes, and coarse stock labels. Exact stock and cost prices are restricted to administrators. Order items select a variant with `variantId`; products without variants use their default product-level price and stock.

## Endpoint groups

All API routes start with `/api`. Authenticate protected requests with `Authorization: Bearer <JWT>`.

- `/auth`, `/dashboard`, `/settings`, `/admin/access`, `/account/admin-access-request`
- `/products`, `/categories`, `/inventory`
- `/customers`, `/orders`
- `/payments`, `/deliveries`, `/feedback`
- `/reports/*`, `/uploads`

List routes accept `page` and `limit` (maximum 100). Request bodies are validated and errors use `{ "message": "..." }`. Mock online payments are disabled by default and can only be enabled in development/test with `ALLOW_MOCK_PAYMENTS=true`; they are unavailable in staging and production. Detailed 500 errors are also restricted to development/test. Uploaded images are signature-checked, limited to 5 MB per file and 10 uploads per IP every 15 minutes. Product image uploads are admin-only; authenticated customers and administrators can upload images for support messages.

Run the end-to-end API and security checks with `npm test` while MongoDB, the seeded database, and the API are running. For the local test API, set `ALLOW_MOCK_PAYMENTS=true` if the suite needs to exercise mock online checkout. The suite covers checkout, customer data isolation, payment permissions, image validation, auth/JWT controls, query sanitization, delivery transitions, rate limiting, reports, and stock safety.
