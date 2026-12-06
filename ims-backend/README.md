# NK Gupta Stores API

CommonJS Node.js/Express API using MongoDB, Mongoose, JWT, Zod validation, Helmet, and per-resource controllers/routes. Amounts are NPR. See the [root README](../README.md) for all setup steps and demo credentials; the full request/response reference is [docs/API.md](../docs/API.md).

## Local setup

1. Use Node.js 18+ and start MongoDB.
2. Copy `.env.example` to `.env`; configure `MONGODB_URI`, a `JWT_SECRET` of at least 32 characters, and `CLIENT_ORIGIN`. The API refuses to start without these required database/JWT settings or if the JWT secret is the example placeholder.
3. Run `npm install`, `npm run seed`, then `npm run dev`. The API listens on port `5000`.
4. Check `GET /api/health`.

Seeded administrator: `admin@example.com` / `Admin123!` in development. Set `SEED_ADMIN_EMAIL` and `SEED_ADMIN_PASSWORD` to customize it. Suppliers and customers share `SEED_DEMO_PASSWORD`, or the seed generates and prints a random password. Production seeding requires `ALLOW_SEED=true` and an explicit `SEED_ADMIN_PASSWORD`.

## Endpoint groups

All API routes start with `/api`. Authenticate protected requests with `Authorization: Bearer <JWT>`.

- `/auth`, `/dashboard`, `/settings`
- `/products`, `/categories`, `/inventory`
- `/customers`, `/suppliers`, `/orders`, `/purchase-orders`
- `/payments`, `/deliveries`, `/feedback`
- `/reports/*`, `/uploads`

List routes accept `page` and `limit` (maximum 100). Request bodies are validated and errors use `{ "message": "..." }`. Online payments are a development-only mock flow controlled by `ALLOW_MOCK_PAYMENTS`; mock confirmations are always disabled in production. Uploaded images are signature-checked and stored locally.

Run the end-to-end API and security checks with `npm test` while MongoDB, the seeded database, and the API are running. The suite covers checkout, scoped supplier data, payment and purchase permissions, image validation, auth/JWT controls, query sanitization, delivery transitions, rate limiting, reports, and stock safety.
