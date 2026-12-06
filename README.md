# NK Gupta Stores Inventory Management System

A role-based wholesale inventory and order system for NK Gupta Stores in Pokhara, Nepal. It supports NK Gold and Action Flame, uses NPR, and includes an Express/MongoDB API and responsive React interface.

## Technology and structure

- Backend: Node.js 18+, Express, Mongoose/MongoDB, JWT, Zod request validation, Helmet, and rate limiting.
- Frontend: React, Vite, React Router, Tailwind CSS, Axios, Recharts, and reusable UI components.
- `ims-backend/src/controllers/`: resource controllers, one per API resource.
- `ims-backend/src/routes/`: resource route modules mounted by `src/app.js`.
- `ims-backend/src/services/`: shared order calculation, stock deduction, and invoice generation.
- `ims-backend/src/models/`: Mongoose schemas.
- `ims-backend/tests/e2e.js`: end-to-end API flow test.
- `ims-frontend/src/`: role-based screens, API/auth integration, shared UI and styling.
- `docs/API.md`: endpoint, role, request, and response reference.
- `docs/SECURITY_AUDIT.md`: latest security assessment scope, findings, regression evidence, and residual risks.

## Setup and run

Requirements: Node.js 20 or newer, npm, and MongoDB 6+ (local or hosted).

1. Start MongoDB and install backend dependencies:

   ```sh
   npm --prefix ims-backend install
   cp ims-backend/.env.example ims-backend/.env
   ```

2. Edit `ims-backend/.env`. Set a strong `JWT_SECRET`, your `MONGODB_URI`, and the frontend origin in `CLIENT_ORIGIN`. The example URI is `mongodb://127.0.0.1:27017/ims`.
3. Install frontend dependencies and configure its API URL:

   ```sh
   npm --prefix ims-frontend install
   cp ims-frontend/.env.example ims-frontend/.env
   ```

   `VITE_API_URL` defaults to `http://localhost:5000/api`.
4. Seed the Pokhara demo records:

   ```sh
   npm run seed
   ```

5. Start both applications from the repository root:

   ```sh
   npm run dev
   ```

   The frontend is served at `http://localhost:5173`, and the API at `http://localhost:5000`. Check `http://localhost:5000/api/health`. Stop both services with Ctrl+C.

Build the frontend with `npm run build`. With MongoDB, the seeded database, and the API running, run the API end-to-end test with `npm test`.

## Environment variables

| Variable | App | Purpose |
|---|---|---|
| `MONGODB_URI` | Backend | Required MongoDB connection string; there is no code fallback. |
| `JWT_SECRET` | Backend | Required signing secret; at least 32 characters and not the example placeholder. |
| `JWT_EXPIRES_IN` | Backend | Token lifetime, default `7d`. |
| `PORT` | Backend | API port, default `5000`. |
| `CLIENT_ORIGIN` | Backend | Allowed browser origin(s), comma-separated; default `http://localhost:5173`. |
| `UPLOAD_DIR` | Backend | Local image storage directory, default `uploads`. |
| `ALLOW_MOCK_PAYMENTS` | Backend | Development-only mock checkout toggle; mock payment confirmation is always disabled in production. |
| `TRUST_PROXY` | Backend | Express proxy trust setting, default `false`; configure only for a trusted reverse proxy. |
| `SEED_ADMIN_NAME` | Backend seed | Initial administrator name. |
| `SEED_ADMIN_EMAIL` | Backend seed | Initial administrator email, default `admin@example.com`. |
| `SEED_ADMIN_PASSWORD` | Backend seed | Initial administrator password, default `Admin123!` for development only. |
| `SEED_DEMO_PASSWORD` | Backend seed | Optional shared supplier/customer demo password; otherwise a random password is generated and printed once per seed run. |
| `ALLOW_SEED` | Backend seed | Must be `true` to intentionally run the seed script in production. |
| `VITE_API_URL` | Frontend | API base URL, default `http://localhost:5000/api`. |

## Demo logins

- Development admin: `admin@example.com` / `Admin123!` (not accepted for production seeding)
- Supplier accounts: `supplier1@nkg.store` through `supplier8@nkg.store`
- Customer accounts include `aarav.gurung@example.com` and `sanjita.thapa@example.com`

The same generated or configured `SEED_DEMO_PASSWORD` is used for seeded suppliers and customers. The seed prints a random password when one is generated; rerunning the seed resets those demo account passwords. The demo admin credential is shown on the login screen only in Vite development mode. Production seeding requires an explicit admin password, rejects the public development default, and resets an existing admin's password to the configured production value. Never use development credentials or the example JWT secret in production.

## Features by role

- **Admin:** dashboard and reorder alerts; product/category CRUD and image upload; product comparison; inventory adjustments/history; customer and supplier management; customer orders and printable invoices; supplier purchase requests and receiving; payment/delivery administration; sales, purchases, sales-vs-purchases, customer, inventory and top-product reports with CSV export; feedback moderation and per-product price/delivery rating averages; business details, hours and notification settings.
- **Customer:** browse/filter products, compare products, add in-stock or pre-order items to cart subject to minimum order quantities, checkout with COD or mock online payment, view/track orders and print invoices, and submit feedback after delivery.
- **Supplier:** view assigned products and relevant sales orders, view purchase requests sent by NK Gupta Stores, accept requests, and update their profile. Admins confirm receipt and stock updates.

## Known limitations

- Online payment is a mock flow and does not connect to eSewa, Khalti, a bank, or a card processor.
- Images are stored locally; production deployment should use managed object storage and backups.
- JWTs are stored in browser localStorage; an XSS-safe, HttpOnly cookie session is not implemented.

## Deploying

- Set `NODE_ENV=production` explicitly for the backend. Production mode hides internal server errors and uses combined request logs; outside production, detailed errors and mock payments are enabled by default.
- Mock payment confirmation is forcibly disabled in production; `ALLOW_MOCK_PAYMENTS=true` cannot enable it. Integrate and verify a payment provider server-side before accepting online payments in production.
- Set `TRUST_PROXY` to the correct Express trust-proxy value only when running behind a trusted reverse proxy; use `false` when there is no proxy.
- Set `API_RATE_LIMIT` and `API_WRITE_RATE_LIMIT` for the expected traffic and shared-IP usage. Defaults are 300 requests and 100 write requests per 15 minutes per IP.
- Configure a strong `JWT_SECRET`, `MONGODB_URI`, and an exact `CLIENT_ORIGIN`. Only set `ALLOW_SEED=true` temporarily when intentionally seeding in production.
- This MVP models one Pokhara stock location. Barcode/RFID, batch/expiry tracking, multiple warehouses, and demand forecasting are not implemented.
