<<<<<<< HEAD
# NK Gupta Stores

NK Gupta Stores is a B2C kitchenware store based in Pokhara. Guests can browse and see prices, customers can order for their homes, and administrators can manage products, variant inventory, orders, campaigns, payments, deliveries, customer support, and reports.

## Tech stack

- **Frontend:** React, Vite, React Router, Axios
- **API:** Node.js, Express
- **Database:** MongoDB with Mongoose
- **Authentication:** bcrypt password hashing and HS256 JWTs

## Folder structure

```text
ims-frontend/                 React storefront, customer account, and admin UI
ims-backend/src/              Express API, models, routes, seed, and services
ims-backend/public/           Original demo SVGs and locally served assets
ims-backend/uploads/          Locally stored uploaded images (created at runtime)
docs/                         API and demo documentation
scripts/                      Local development process helper
```

## Setup and run

Requirements: Node.js 20 or newer, npm, and a reachable MongoDB instance.

1. Install each app's dependencies:

   ```sh
   npm --prefix ims-backend install
   npm --prefix ims-frontend install
   ```

2. Create local environment files:

   ```sh
   cp ims-backend/.env.example ims-backend/.env
   cp ims-frontend/.env.example ims-frontend/.env
   ```

3. Edit `ims-backend/.env`: set `MONGODB_URI` to your database, a private random `JWT_SECRET`, `PORT=5055`, `CLIENT_ORIGIN=http://localhost:5180`, `GOOGLE_CLIENT_ID`, `GOOGLE_CLIENT_SECRET`, and `GOOGLE_CALLBACK_URL=http://localhost:5055/api/auth/google/callback`. Optionally set a separate `OAUTH_SESSION_SECRET` (at least 32 random characters). In Google Cloud, create a **Web application** OAuth client and add the callback URL as an authorized redirect URI. In `ims-frontend/.env`, set `VITE_API_URL=http://localhost:5055/api` and the Firebase web app values `VITE_FIREBASE_API_KEY`, `VITE_FIREBASE_AUTH_DOMAIN`, `VITE_FIREBASE_PROJECT_ID`, and `VITE_FIREBASE_APP_ID`. Customer and administrator Google sign-in use Passport's OAuth 2.0 authorization-code flow with state and PKCE; Google can create or link customer accounts, but admin sign-in only accepts an existing active administrator and never grants admin access. Keep the client secret in the backend environment. In Firebase Authentication, enable Email/Password sign-in, configure the email verification template, authorize your frontend domains, and keep the already-configured Phone sign-in and SMS region policy. Use Firebase test phone numbers/codes during local development.

4. Seed the demo data and credentials:

   ```sh
   npm --prefix ims-backend run seed
   ```

   The command prints the demo customer password and admin login path once. The development admin defaults to `admin@example.com` with password `Admin123!`; set `SEED_ADMIN_EMAIL` and `SEED_ADMIN_PASSWORD` in the backend environment to use different local credentials. Never use development defaults in production. Existing customer data can be cleaned manually with `npm --prefix ims-backend run migrate:b2c`; old products can be converted with `npm --prefix ims-backend run migrate:variants`. Neither migration runs during startup or seeding.

5. Start both apps from the repository root:

   ```sh
   npm run dev
   ```

   The frontend is at `http://localhost:5180`; the API is at `http://localhost:5055`. Check API health at `http://localhost:5055/api/health`.

Run backend tests with `npm test` from `ims-backend/`, build the frontend with `npm run build` from `ims-frontend/`, and check dependencies with `npm audit` from each app.

## Roles and pages

There are only two roles:

- **Customer:** browse, register, manage an account, and place orders.
- **Admin:** manage the store and fulfill orders. The admin sign-in page is `/admin/login` and is intentionally not linked from the public storefront. `/admin` requires an administrator session.

### Storefront pages

- For You home and a separate Shop All catalogue
- Categories directory, category-filtered listings, search, brands, new items, and campaigns
- Product details
- Cart
- Customer registration and sign-in

Guests can browse the full public catalogue and see selling prices, campaign prices, specifications, tags, and coarse availability. Customers must sign in to complete checkout and use account actions; adding items to a cart does not place an order. Cost prices, exact stock counts, and inactive products remain private to guests.

### Customer account pages

- Profile and addresses
- Wishlist and recently viewed
- Orders and order tracking
- Messages
- Returns and product requests
- Notifications

Customer account pages include Profile, Addresses, Wishlist, Recently viewed, Order history, Messages, Returns, Product requests, and Notifications. Order details include an invoice. Invoices and checkout totals are in NPR.
The demo seed features four products from both brands in the Shop All carousel. Admins can choose multiple featured products in **Admin → Settings**; the carousel advances automatically and can be navigated with its arrows. Select **No advertisement** to hide it. Admins can also upload up to eight sponsored images with a headline, optional description, and optional site-relative or HTTPS destination. These appear in the For You Sponsored section.

## Currency behavior

NPR is the store's base and transaction currency. Customers can choose NPR, INR, or USD for display; the conversion rates are manually maintained by an administrator. Currency selection does not change order or invoice currency.

## Security measures

- Passwords are bcrypt-hashed; signed tokens use HS256.
- Customer API access is scoped to the authenticated customer; admin endpoints enforce the admin role.
- Requests are validated and unsafe query keys are rejected. Order prices and campaign discounts are calculated by the server; order requests accept product/variant IDs and quantities only. Each product variant is limited to 50 units per order line, and an order may contain at most 50 lines.
- Public routes have a separate 1,000-request limit per 15 minutes, and successful public reads cache for 60 seconds; configurable general and write limits apply to other API requests.
- Production responses suppress detailed errors, mock payments are disabled, and production seeding requires explicit safeguards.
- The frontend keeps the JWT in `localStorage`; see the limitations below.

## Deploying

Set `NODE_ENV=production` in the API environment. Review these variables before deployment:

| Variable | Purpose |
| --- | --- |
| `NODE_ENV` | Set to `production` to disable mock payments and detailed errors. |
| `ALLOW_MOCK_PAYMENTS` | Enables development mock-payment flows; production always disables them. |
| `TRUST_PROXY` | Configure trusted reverse-proxy handling when deployed behind a proxy. |
| `API_RATE_LIMIT` | General API request limit. |
| `API_WRITE_RATE_LIMIT` | API write-request limit. |
| `SEED_ADMIN_NAME`, `SEED_ADMIN_EMAIL`, `SEED_ADMIN_PASSWORD` | Seeded administrator details. Set a unique strong password in production. |
| `SUPER_ADMIN_EMAIL` | Bootstrap/fallback super-administrator email; defaults to `SEED_ADMIN_EMAIL`, then `admin@example.com`. Additional super administrators can be assigned from Admin access. |
| `SEED_DEMO_PASSWORD` | Shared password for demo customer accounts; generated randomly if unset. |
| `ALLOW_SEED` | Must be `true` to intentionally run the seed in production. |

Currency rates are manual and must be maintained by an administrator; they are not fetched from a live exchange-rate provider.

## Known limitations

- Payments are mock/demo flows; no external payment gateway processes a charge.
- Currency rates are manually maintained and conversions are display-only.
- JWTs are stored in browser `localStorage`.
- Uploaded images are stored on the local filesystem; use durable object storage for a multi-instance deployment.
=======
# ims
>>>>>>> keen/SECONDIDEA
