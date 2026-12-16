# API reference

Base URL: `http://localhost:5055/api`. Public storefront routes under `/public`, health, registration, login and static uploaded images do not require authentication. Other routes require `Authorization: Bearer <JWT>` and admin routes require the admin role. Monetary order values are NPR. Lists use `?page=1&limit=20` (limit capped at 100) and return:

```json
{
  "data": [],
  "pagination": { "page": 1, "limit": 20, "total": 0, "pages": 0 }
}
```

Body validation errors return HTTP 400 with `{ "message": "Request validation failed", "errors": [{ "field": "name", "message": "..." }] }`. Other API errors return `{ "message": "..." }`. Request bodies shown below are JSON unless marked multipart.

Nested/object query values, dotted keys and keys beginning with `$` return HTTP 400. Brand, order/payment/delivery/feedback status, and stock-status filters accept only their documented enum values.

## Health and authentication

| Method and path | Access | Request body / query | Success response |
|---|---|---|---|
| `GET /health` | Public | — | `{ "status": "ok", "service": "ims-backend" }` |
| `POST /auth/register` | Public; creates customer | `{ "name": "Sita Gurung", "email": "sita@example.com", "password": "AtLeast8Chars", "phone": "+977 9800000000" }` | `201 { "data": { "_id": "...", "name": "Sita Gurung", "role": "customer" }, "token": "..." }` |
| `POST /auth/password-reset/check` | Public; rate-limited to 10 requests per 5 minutes | `{ "email": "admin@example.com", "role": "admin" }` or customer role | Always returns `200 { "data": { "accepted": true, "message": "..." } }` regardless of whether the account exists, preventing email/role enumeration. Excess requests return `429`. |
| `POST /auth/login` | Public; customer credentials | `{ "email": "sita@example.com", "password": "Customer123!" }` | `{ "data": { "_id": "...", "email": "sita@example.com", "role": "customer" }, "token": "..." }` |
| `POST /auth/admin/login` | Public; administrator credentials | `{ "email": "admin@example.com", "password": "AdminPassword123!" }` | `{ "data": { "_id": "...", "email": "admin@example.com", "role": "admin" }, "token": "..." }` |
| `GET /auth/google?consent=1&adult=1&returnTo=/cart` | Public; customer Google OAuth | Starts Passport's Google OAuth 2.0 authorization-code flow. `returnTo` must be a same-site path. | Redirects to Google with state and PKCE; Google returns to configured `GOOGLE_CALLBACK_URL`. |
| `GET /auth/google/callback` | Google OAuth callback | Google authorization response; do not call directly | Validates the OAuth state, creates or links a customer, then redirects to the frontend callback. |
| `POST /auth/google/exchange` | Frontend callback; short-lived HttpOnly OAuth session cookie and allowed `Origin` required | Empty JSON object | Consumes the one-time session and returns `{ "data": { "_id": "...", "role": "customer" }, "token": "...", "returnTo": "/cart" }`. |
| `POST /auth/admin/phone-login` | Public; rate-limited; Firebase SMS-verified phone ID token | `{ "firebaseIdToken": "<Firebase phone ID token>" }` | `{ "data": { "_id": "...", "phone": "+9779800000000", "role": "admin" }, "token": "..." }`; succeeds only when the phone matches exactly one active admin. |
| `POST /auth/firebase/login` | Public; recent, verified Firebase Email/Password identity for an active account | `{ "firebaseIdToken": "<Firebase ID token>", "password": "NewPassword123", "role": "admin" }`; `role` is optional and defaults to `customer`. The backend independently verifies the supplied password with Firebase Identity Toolkit and checks that its UID/email match the ID token before synchronizing the API password. The verified Firebase UID is bound to the account. | `{ "data": { "_id": "...", "email": "admin@example.com", "role": "admin" }, "token": "..." }` |
| `POST /auth/phone/verify` | Authenticated customer | `{ "firebaseIdToken": "<Firebase phone-auth ID token>" }` | `{ "data": { "_id": "...", "phoneVerified": true } }` |
| `POST /auth/email/verify` | Authenticated customer | `{ "firebaseIdToken": "<Firebase verified-email ID token>" }` | `{ "data": { "_id": "...", "emailVerified": true } }` |
| `GET /auth/me` | Any authenticated user | — | `{ "data": { "_id": "...", "name": "...", "role": "customer" } }` |
| `PATCH /auth/me`, `PUT /auth/me` | Any authenticated user | Profile fields; include `"currentPassword":"CurrentPassword123"` when changing `email` or `password`. | `{ "data": { "_id": "...", "name": "Sita Gurung" } }` |

Passwords are never included in success responses.

## Public storefront

Public product payloads include selling prices and active campaign discounts, but omit cost price and exact stock quantity. Availability is presented as a coarse stock label. The full public catalogue is available through pagination; filtering supports `search`, `brand`, `category`, `sort`, `page`, and `limit`. Brand is `NK Gold` or `Action Flame`; sort is `newest` or `name`. The server recalculates campaign discounts when an order is placed.

| Method and path | Access | Request body / query | Success response |
|---|---|---|---|
| `GET /public/products` | Public | Catalog filters above | `{ "data": [{ "id":"...", "name":"Gold Saucepan", "sellingPrice":1120, "discountPercent":0, "availabilityStatus":"in-stock", "stockLabel":"in stock", "variants":[{"id":"...","label":"26 cm","attributes":{"size":"26 cm"},"price":1120,"stockLabel":"in stock"}] }], "pagination":{...} }` |
| `GET /public/products/:id` | Public | Product ID | `{ "data": { "id":"...", "name":"Gold Saucepan", "sellingPrice":1120, "discountPercent":0, "variants":[] } }` |
| `GET /public/categories`, `GET /public/brands` | Public | — | `{ "data": [] }` |
| `GET /public/new`, `GET /public/top-sales`, `GET /public/top-products` | Public | Same filters as catalog | Filtered product list. New arrivals are flagged products or products created within 30 days; top sales uses delivered orders; top products uses featured products. |
| `GET /public/campaigns` | Public | — | `{ "data": [{ "id":"...", "title":"...", "startsAt":"...", "endsAt":"...", "percentDiscount":10 }] }`; only active campaigns are returned. |
| `GET /public/legal-documents` | Public | — | `{ "data": { "privacyPolicy": { "intro":"...", "sections":[{ "heading":"...", "body":"..." }] }, "termsAndConditions": { ... } } }`; text is rendered as plain text and is managed by admins. |
| `GET /public/currency` | Public | — | Includes `data` with admin-maintained display rates, `advertisements` with selected public product cards, and `sponsoredAds` as `{ "id":"...", "title":"...", "description":"...", "imageUrl":"/uploads/...", "linkUrl":"/products" }` display records. Orders are still priced and charged in NPR. |
| `POST /public/track` | Public; rate-limited | `{ "orderNumber":"ORD-...", "phoneOrEmail":"customer phone or email" }` | `{ "data": { "status":"shipped", "timeline":[{ "status":"processing", "createdAt":"..." }] } }`. A mismatch returns the same 404 as an unknown order. |

## Catalogue and inventory

| Method and path | Access | Request body / query | Success response |
|---|---|---|---|
| `GET /products` | Any authenticated user | Optional `page`, `limit`, `search`, `brand`, `category`, `stockStatus` | Paginated products. Non-admin users do not receive cost prices or exact stock counts. |
| `GET /products/:id` | Any authenticated user | Product ID | `{ "data": { "_id": "...", "name": "Gold Saucepan", "sellingPrice": 1120, "stockLabel": "in stock", "availabilityStatus": "in-stock" } }`; non-admin cost prices and exact stock counts are omitted. |
| `POST /products` | Admin | `{ "name":"Gold Saucepan", "sku":"NKG-CK-020", "category":"<categoryId>", "brand":"NK Gold", "variants":[{"sku":"NKG-CK-020-26","label":"26 cm","price":1120,"costPrice":780,"stock":12,"lowStockLevel":4}] }` | `201 { "data": { "_id": "...", "name": "Gold Saucepan", "variants": [] } }` |
| `PATCH /products/:id`, `PUT /products/:id` | Admin | Product fields, including up to 30 variants and five images; for example `{ "sellingPrice":1190, "minStock":5, "availabilityStatus":"pre-order" }` | `{ "data": { "_id": "...", "sellingPrice": 1190 } }` |
| `DELETE /products/:id` | Admin | Product ID | `{ "data": { "_id": "...", "isActive": false }, "message": "Product deactivated" }` |
| `GET /categories` | Any authenticated user | Optional `page`, `limit`, `search` | Paginated category list. |
| `POST /categories` | Admin | `{ "name":"Cookware", "description":"Pots and pans", "imageUrl":"/uploads/image.png" }` | `201 { "data": { "_id": "...", "name": "Cookware" } }` |
| `PATCH /categories/:id`, `PUT /categories/:id` | Admin | Any of `{ "name":"Cookware", "description":"Updated description", "imageUrl":"/uploads/image.png", "isActive":true }` | `{ "data": { "_id": "...", "name": "Cookware" } }` |
| `DELETE /categories/:id` | Admin | Category ID | `{ "data": { "_id": "...", "isActive": false }, "message": "Category deactivated" }` |
| `GET /inventory` | Admin | Optional `brand`, `category`, `stockStatus=low-stock\|out-of-stock\|in-stock`, `page`, `limit` | `{ "data": [], "summary": { "totalProducts": 20, "lowStock": 2, "outOfStock": 1, "lowStockProducts": [] }, "pagination": { ... } }` |
| `GET /inventory/report` | Admin | Same filters as `GET /inventory` | Inventory report with summary, valuation, and reorder alerts. |
| `GET /inventory/movements` | Admin | Optional `productId`, `type`, `reason`, `page`, `limit` | Paginated movement list. |
| `POST /inventory/update-stock`, `POST /inventory/adjustments` | Admin | `{ "productId":"<productId>", "type":"purchase", "quantity":5, "unitCost":780, "reason":"restock" }`. `unitCost` is optional and accepted only for `purchase`; other stock adjustment types remain supported. | `201 { "data": { "product": { "stock": 17 }, "movement": { "type": "purchase", "quantity": 5, "unitCost": 780 } } }` |

## Customers

| Method and path | Access | Request body / query | Success response |
|---|---|---|---|
| `GET /customers` | Admin | Optional `search`, `active`, `page`, `limit` | Paginated customers including `orderCount` and `totalSpent`. |
| `POST /customers` | Admin | `{ "name":"Sita Gurung", "email":"sita@example.com", "password":"Customer123!", "phone":"+977 9800000000", "address":"Pokhara" }` | `201 { "data": { "_id": "...", "role": "customer" } }` |
| `PATCH /customers/:id`, `PUT /customers/:id` | Admin | Any of `{ "name":"Sita Gurung", "phone":"+977 9800000000", "address":"Pokhara", "isActive":false, "password":"NewPassword123" }` | `{ "data": { "_id": "...", "isActive": false } }` |
| `DELETE /customers/:id` | Admin | Customer ID | Deactivates the customer; returns `{ "data": { ... }, "message": "customer deactivated" }`. |
## Customer orders, payments, deliveries, and feedback

| Method and path | Access | Request body / query | Success response |
|---|---|---|---|
| `GET /orders` | Admin; customer sees own orders | Optional `status`, `search`, `customer`, `page`, `limit` | Paginated order list. |
| `POST /orders` | Admin or customer (customer ID is taken from JWT) | Up to 50 lines, quantity 1–50 per product variant; duplicate product/variant lines are combined and also capped at 50. `{ "items":[{ "product":"<productId>", "variantId":"<variantId>", "quantity":2 }], "paymentMethod":"cod", "shippingAddress":{"province":"Gandaki","district":"Kaski","city":"Pokhara","ward":"6","landmark":"Lakeside Road","country":"Nepal"} }`. Checkout provides Nepal location dropdowns for province, district, city/municipality, and municipality-specific ward numbers. The saved address is formatted in province, district, city, ward, landmark, country order. The server selects the current price and campaign discount; client-supplied prices are rejected. Only admins may supply a discount, which cannot exceed subtotal. Tax is currently zero until a tax policy is configured. | `201 { "data": { "_id": "...", "orderNumber": "ORD-...", "total": 2240, "status": "pending", "paymentStatus": "unpaid" } }` |
| `GET /orders/:id` | Admin or owner customer | Order ID | `{ "data": { "_id": "...", "items": [], "payment": {}, "delivery": {} } }`. |
| `PATCH /orders/:id/status` | Admin | `{ "status":"processing" }`; next states are `processing`, `shipped`, `delivered`, or `cancelled` when allowed by the transition. | `{ "data": { "_id": "...", "status": "shipped" } }` |
| `GET /orders/:id/invoice` | Admin or owner customer | Order ID | Printable HTML invoice; response content type is `text/html`. |
| `GET /payments` | Admin or customer (own payments) | Optional `order`, `status`, `page`, `limit` | Paginated payment list. |
| `POST /payments` | Admin only | `{ "order":"<orderId>", "amount":1120, "method":"cash", "transactionId":"optional-reference" }` | `201 { "data": { "_id": "...", "status": "paid" }, "orderPaymentStatus": "paid" }` |
| `POST /payments/:orderId` | Admin or owner customer; development mock flow must be enabled | `{ "method":"online", "transactionId":"optional-reference" }`; use `{ "simulateFailure":true }` to exercise the retryable mock failure. Cancelled orders are rejected. Mock confirmation is always disabled in production, even if `ALLOW_MOCK_PAYMENTS=true`; use a verified provider integration for production payments. | Development only: `201 { "message":"Mock online payment confirmed", "data": { "payment": {}, "order": {} } }`; production: `403` |
| `PATCH /payments/:id` | Admin | `{ "status":"refunded" }` to mark a full payment refunded; other accepted statuses are `pending`, `completed`, `paid`, and `failed`. | `{ "data": { "_id": "...", "status": "refunded" }, "orderPaymentStatus": "refunded" }`; the order status is recomputed from all payment records. |
| `GET /deliveries` | Admin or customer (own deliveries) | Optional `status`, `order`, `page`, `limit` | Paginated deliveries. |
| `POST /deliveries` | Admin | `{ "order":"<orderId>", "recipientName":"Sita Gurung", "phone":"+977 9800000000", "address":"Lakeside, Pokhara" }` | `201 { "data": { "_id": "...", "status": "pending" } }` |
| `PATCH /deliveries/:id` | Admin | Any of `{ "status":"in_transit", "trackingNumber":"PKR-123", "estimatedDelivery":"2026-12-05T12:00:00.000Z" }`; delivery can be marked delivered only when its order is shipped. | `{ "data": { "_id": "...", "status": "in_transit" } }` |
| `GET /feedback` | Admin; customer sees own feedback | Optional `status`, `product`, `page`, `limit` | Paginated feedback. |
| `GET /feedback/product-ratings` | Admin | — | `{ "data": [{ "productId":"...", "productName":"...", "averagePriceRating":4.5, "averageDeliveryTimeRating":4.8, "feedbackCount":2 }] }` |
| `POST /feedback` | Customer; only for their delivered orders | `{ "order":"<orderId>", "rating":5, "priceRating":4, "deliveryTimeRating":5, "comment":"Arrived safely in Pokhara" }` | `201 { "data": { "_id": "...", "rating": 5, "status": "pending" } }` |
| `PATCH /feedback/:id`, `PUT /feedback/:id` | Admin moderates; customer edits own pending feedback | `{ "status":"published" }` for admin, or `{ "rating":4, "comment":"Updated feedback" }` for the owner. Published/rejected feedback cannot be edited by a customer. | `{ "data": { "_id": "...", "status": "published" }` |

`POST /orders/:id/cancel` and `POST /orders/:id/reorder` are available to the owning customer. Cancellation is limited to eligible unpaid orders; reorder creates a new order using current availability and prices. An administrator may record a return refund using the return workflow below. Refund ledger entries adjust the order's paid balance but do not call a payment provider; any external payment must be refunded separately.

## Customer account and store operations

All `/account` endpoints require a customer JWT. Address, wishlist, notification, message, return, and product-request records are scoped to that customer. Admin support endpoints are under `/admin` and require an admin JWT.

| Method and path | Access | Request body / query | Success response |
|---|---|---|---|
| `GET`, `PATCH /account/profile` | Customer | Profile fields; email change requires `currentPassword` | `{ "data": { "name":"...", "email":"...", "currencyPreference":"NPR" } }` |
| `GET`, `POST /account/addresses`; `PATCH`, `DELETE /account/addresses/:id`; `PATCH /account/addresses/:id/default` | Customer | Address fields on create/update | Address data or `{ "message":"Address deleted" }` |
| `GET`, `POST /account/wishlist`; `DELETE /account/wishlist/:productId` | Customer | `POST` body `{ "productId":"..." }` | Wishlist products omit cost price. |
| `GET /account/recently-viewed`; `POST /account/recently-viewed/:productId` | Customer | Product ID | Recently viewed products, newest first. |
| `GET /account/notifications`; `PATCH /account/notifications/:id/read` | Customer | — | Notification list and unread count; updates are owner-scoped. |
| `GET`, `POST /account/messages` | Customer | `POST` body `{ "body":"..." }` | `{ "data": { "messages":[] } }` |
| `GET /account/returns`; `POST /account/returns` | Customer; delivered owned order only | `{ "order":"<orderId>", "product":"<productId>", "quantity":1, "reason":"..." }` | `201 { "data": { "status":"pending", "refundAmount":0 } }` |
| `GET /account/product-requests`; `POST /account/product-requests` | Customer | `{ "name":"...", "description":"...", "quantity":10, "targetPrice":100 }` | `201 { "data": { "status":"pending" } }` |
| `PUT /account/settings/currency` | Customer | `{ "currencyPreference":"NPR|INR|USD" }` | `{ "data": { "currencyPreference":"INR" } }`; display preference only. |
| `GET`, `POST /campaigns`; `PATCH`, `PUT`, `DELETE /campaigns/:id` | Admin | Campaign title, active dates, products, optional percent discount and banner | Campaign data; public catalog prices apply the best active campaign discount. |
| `GET /admin/messages`; `POST /admin/messages/:id/reply` | Admin | Reply body `{ "body":"..." }` | Message thread; customer receives an in-app notification. |
| `GET /admin/returns`; `PATCH /admin/returns/:id` | Admin | Status `approved`, `rejected`, or `refunded`; refund requires prior approval | Refund records the eligible order-item value in the payment ledger, reduces `paidAmount`, updates payment status, and notifies the customer. Concurrent duplicate refund attempts are rejected. This is bookkeeping only, not a transfer of funds. |
| `GET /admin/product-requests`; `PATCH /admin/product-requests/:id` | Admin | Status `reviewing`, `fulfilled`, or `rejected` and optional `adminNote` | Updated request; customer receives an in-app notification. |

Admin exchange rates are configured with `PUT /settings` using `currencyRates: { "INR":0.625, "USD":0.0071 }`; NPR is fixed at 1. Exchange rates and customer currency preferences affect storefront display only; order totals remain NPR.

## Dashboard, reports, settings, and images

| Method and path | Access | Request body / query | Success response |
|---|---|---|---|
| `GET /dashboard` | Admin | — | `{ "data": { "summary": { "totalRevenue": 0, "newOrders": 0, "activeProducts": 0, "activeCustomers": 0 }, "monthlySales": [], "stockByCategory": [], "recentOrders": [], "recentFeedback": [], "reorderAlerts": [] } }` |
| `GET /reports/sales` | Admin | Optional `from`, `to` (date or ISO timestamp), `brand` | `{ "data": { "data": [{ "date":"2026-12-04", "brand":"NK Gold", "revenue":2240, "orderCount":1 }], "revenue":2240, "orderCount":1, "averageOrderValue":2240 } }` |
| `GET /reports/purchases` | Admin | Optional `from`, `to`, `brand` | `{ "data": { "data": [{ "name":"Gold Saucepan", "brand":"NK Gold", "quantity":5, "totalCost":3900 }] } }` |
| `GET /reports/sales-vs-purchases` | Admin | Optional `from`, `to`, `brand` | `{ "data": { "data": [{ "date":"2026-12-04", "salesRevenue":2240, "purchaseCost":3900 }] } }` |
| `GET /reports/top-products` | Admin | Optional `from`, `to`, `brand` | `{ "data": { "data": [{ "name":"Gold Saucepan", "sku":"NKG-CK-020", "quantitySold":2, "revenue":2240 }] } }` |
| `GET /reports/inventory` | Admin | Optional inventory filters | Same inventory report shape as `GET /inventory`. |
| `GET /reports/customers` | Admin | Optional `from`, `to` | `{ "data": { "data": [{ "name":"Sita Gurung", "email":"sita@example.com", "orderCount":1, "totalSpent":2240 }] } }` |
| `GET /reports/:report/export` | Admin | Supported `report`: `sales`, `purchases`, `sales-vs-purchases`, `top-products`, `inventory`, `customers`; optional report filters | CSV download (`text/csv`). |
| `GET /settings` | Admin | — | `{ "data": { "companyName":"NK Gupta Stores", "address":"Pokhara, Nepal", "businessHours":"Sunday-Friday, 09:00-18:00", "notifications":{"lowStock":true,"newOrders":true,"payments":true} } }` |
| `PUT /settings` | Admin | Any of `{ "companyName":"NK Gupta Stores", "phone":"+977 9800000000", "address":"Pokhara, Nepal", "businessHours":"Sunday-Friday, 09:00-18:00", "notifications":{"lowStock":true,"newOrders":false,"payments":true}, "sponsoredAds":[{"title":"Kitchen essentials","description":"Optional copy","imageUrl":"/uploads/<filename>","linkUrl":"/products"}], "legalDocuments":{"privacyPolicy":{"intro":"...","sections":[{"heading":"Information","body":"..."}]},"termsAndConditions":{"intro":"...","sections":[{"heading":"Orders","body":"..."}]}} }` | `{ "data": { "companyName":"NK Gupta Stores", "notifications": { ... }, "legalDocuments": { ... } } }`; legal document sections are limited to 30 and plain-text content is validated by length. |
| `POST /uploads` | Admin; multipart form field `image` (JPEG/PNG/WEBP/GIF, up to 5 MB) | Multipart file | `201 { "data": { "url": "/uploads/<filename>", "filename": "...", "size": 12345 } }` |
| `GET /uploads/:filename` | Public static file | — | Image bytes with the matching image content type. |
