# API reference

Base URL: `http://localhost:5000/api`. Except for health, registration, login and static uploaded images, endpoints require `Authorization: Bearer <JWT>`. Monetary values are NPR. Lists use `?page=1&limit=20` (limit capped at 100) and return:

```json
{
  "data": [],
  "pagination": { "page": 1, "limit": 20, "total": 0, "pages": 0 }
}
```

Body validation errors return HTTP 400 with `{ "message": "Request validation failed", "errors": [{ "field": "name", "message": "..." }] }`. Other API errors return `{ "message": "..." }`. Request bodies shown below are JSON unless marked multipart.

Nested/object query values, dotted keys and keys beginning with `$` return HTTP 400. Brand, order/payment/delivery/purchase/feedback status, and stock-status filters accept only their documented enum values.

## Health and authentication

| Method and path | Access | Request body / query | Success response |
|---|---|---|---|
| `GET /health` | Public | — | `{ "status": "ok", "service": "ims-backend" }` |
| `POST /auth/register` | Public; creates customer or supplier | `{ "name": "Sita Gurung", "email": "sita@example.com", "password": "AtLeast8Chars", "phone": "+977 9800000000", "address": "Lakeside, Pokhara", "role": "customer" }`. For suppliers, use `"role":"supplier"` and include `"companyName":"Pokhara Kitchen Traders"`. | `201 { "data": { "_id": "...", "name": "Sita Gurung", "role": "customer" }, "token": "..." }` |
| `POST /auth/login` | Public | `{ "email": "admin@example.com", "password": "Admin123!", "role": "admin" }`; role is optional. | `{ "data": { "_id": "...", "email": "admin@example.com", "role": "admin" }, "token": "..." }` |
| `GET /auth/me` | Any authenticated user | — | `{ "data": { "_id": "...", "name": "...", "role": "supplier" } }` |
| `PATCH /auth/me`, `PUT /auth/me` | Any authenticated user | Profile fields; include `"currentPassword":"CurrentPassword123"` when changing `email` or `password`. | `{ "data": { "_id": "...", "name": "Sita Gurung" } }` |

Passwords are never included in success responses.

## Catalogue and inventory

| Method and path | Access | Request body / query | Success response |
|---|---|---|---|
| `GET /products` | Any authenticated user; suppliers see assigned products | Optional `page`, `limit`, `search`, `brand`, `category`, `supplier`, `stockStatus`; only admins can filter by supplier | Paginated products. Non-admin users do not receive cost price; customers do not receive supplier details. |
| `GET /products/:id` | Any authenticated user; supplier restricted to its own product | Product ID | `{ "data": { "_id": "...", "name": "Gold Saucepan", "sellingPrice": 1120, "stock": 12, "availabilityStatus": "in-stock" } }`; non-admin cost price is omitted, and customer supplier data is omitted. |
| `POST /products` | Admin | `{ "name":"Gold Saucepan", "sku":"NKG-CK-020", "category":"<categoryId>", "supplier":"<supplierId>", "brand":"NK Gold", "costPrice":780, "sellingPrice":1120, "stock":12, "minStock":4, "minOrderQuantity":2, "availabilityStatus":"in-stock" }` | `201 { "data": { "_id": "...", "name": "Gold Saucepan", "stock": 12 } }` |
| `PATCH /products/:id`, `PUT /products/:id` | Admin | Any product fields; for example `{ "sellingPrice":1190, "minStock":5, "minOrderQuantity":2, "availabilityStatus":"pre-order" }` | `{ "data": { "_id": "...", "sellingPrice": 1190 } }` |
| `DELETE /products/:id` | Admin | Product ID | `{ "data": { "_id": "...", "isActive": false }, "message": "Product deactivated" }` |
| `GET /categories` | Any authenticated user | Optional `page`, `limit`, `search` | Paginated category list. |
| `POST /categories` | Admin | `{ "name":"Cookware", "description":"Pots and pans", "imageUrl":"/uploads/image.png" }` | `201 { "data": { "_id": "...", "name": "Cookware" } }` |
| `PATCH /categories/:id`, `PUT /categories/:id` | Admin | Any of `{ "name":"Cookware", "description":"Updated description", "imageUrl":"/uploads/image.png", "isActive":true }` | `{ "data": { "_id": "...", "name": "Cookware" } }` |
| `DELETE /categories/:id` | Admin | Category ID | `{ "data": { "_id": "...", "isActive": false }, "message": "Category deactivated" }` |
| `GET /inventory` | Admin | Optional `brand`, `category`, `stockStatus=low-stock\|out-of-stock\|in-stock`, `page`, `limit` | `{ "data": [], "summary": { "totalProducts": 20, "lowStock": 2, "outOfStock": 1, "lowStockProducts": [] }, "pagination": { ... } }` |
| `GET /inventory/report` | Admin | Same filters as `GET /inventory` | Inventory report with summary, valuation, and reorder alerts. |
| `GET /inventory/movements` | Admin | Optional `productId`, `type`, `reason`, `page`, `limit` | Paginated movement list. |
| `POST /inventory/update-stock`, `POST /inventory/adjustments` | Admin | `{ "productId":"<productId>", "type":"add", "quantity":5, "reason":"restock", "notes":"Supplier delivery" }`. `type` is `add`, `remove`, or `set`; legacy adjustment fields remain accepted. | `201 { "data": { "product": { "stock": 17 }, "movement": { "type": "purchase", "quantity": 5 } } }` |

## Customers and suppliers

| Method and path | Access | Request body / query | Success response |
|---|---|---|---|
| `GET /customers` | Admin | Optional `search`, `active`, `page`, `limit` | Paginated customers including `orderCount` and `totalSpent`. |
| `POST /customers` | Admin | `{ "name":"Sita Gurung", "email":"sita@example.com", "password":"Customer123!", "phone":"+977 9800000000", "address":"Pokhara" }` | `201 { "data": { "_id": "...", "role": "customer" } }` |
| `PATCH /customers/:id`, `PUT /customers/:id` | Admin | Any of `{ "name":"Sita Gurung", "phone":"+977 9800000000", "address":"Pokhara", "isActive":false, "password":"NewPassword123" }` | `{ "data": { "_id": "...", "isActive": false } }` |
| `DELETE /customers/:id` | Admin | Customer ID | Deactivates the customer; returns `{ "data": { ... }, "message": "customer deactivated" }`. |
| `GET /suppliers` | Admin | Optional `search`, `active`, `page`, `limit` | Paginated suppliers including active `productCount`. |
| `POST /suppliers` | Admin | `{ "name":"Prakash Shrestha", "companyName":"Phewa Kitchen Suppliers", "email":"supplier@example.com", "password":"Supplier123!", "phone":"+977 9800000000", "address":"Pokhara" }` | `201 { "data": { "_id": "...", "role": "supplier" } }` |
| `PATCH /suppliers/:id`, `PUT /suppliers/:id` | Admin | Any of `{ "name":"Prakash Shrestha", "companyName":"Phewa Traders", "phone":"+977 9800000000", "isActive":true }` | `{ "data": { "_id": "...", "isActive": true } }` |
| `DELETE /suppliers/:id` | Admin | Supplier ID | Deactivates the supplier. |

## Customer orders, payments, deliveries, and feedback

| Method and path | Access | Request body / query | Success response |
|---|---|---|---|
| `GET /orders` | Admin; customer sees own orders; supplier sees relevant orders | Optional `status`, `search`, `customer`, `page`, `limit` | Paginated order list. |
| `POST /orders` | Admin or customer (customer ID is taken from JWT) | Up to 50 items, quantity 1–1000 per product line; `{ "items":[{ "product":"<productId>", "quantity":2 }], "paymentMethod":"cod", "shippingAddress":{"street":"Lakeside","city":"Pokhara","country":"Nepal"} }`. Customer discounts/taxes are ignored; only admins may supply a discount, which cannot exceed subtotal. Tax is computed on the server (currently zero until a tax policy is configured). | `201 { "data": { "_id": "...", "orderNumber": "ORD-...", "total": 2240, "status": "pending", "paymentStatus": "unpaid" } }` |
| `GET /orders/:id` | Admin; owner customer; supplier whose product is in the order | Order ID | `{ "data": { "_id": "...", "items": [], "payment": {}, "delivery": {} } }`. Supplier views include only their products and subtotal, with customer contact/full address and whole-order payment amount redacted. |
| `PATCH /orders/:id/status` | Admin | `{ "status":"processing" }`; next states are `processing`, `shipped`, `delivered`, or `cancelled` when allowed by the transition. | `{ "data": { "_id": "...", "status": "shipped" } }` |
| `GET /orders/:id/invoice` | Admin or owner customer | Order ID | Printable HTML invoice; response content type is `text/html`. |
| `GET /payments` | Admin or customer (own payments) | Optional `order`, `status`, `page`, `limit` | Paginated payment list. |
| `POST /payments` | Admin only | `{ "order":"<orderId>", "amount":1120, "method":"cash", "transactionId":"optional-reference" }` | `201 { "data": { "_id": "...", "status": "paid" }, "orderPaymentStatus": "paid" }` |
| `POST /payments/:orderId` | Admin or owner customer; development mock flow must be enabled | `{ "method":"online", "transactionId":"optional-reference" }`; use `{ "simulateFailure":true }` to exercise the retryable mock failure. Cancelled orders are rejected. Mock confirmation is always disabled in production, even if `ALLOW_MOCK_PAYMENTS=true`; use a verified provider integration for production payments. | Development only: `201 { "message":"Mock online payment confirmed", "data": { "payment": {}, "order": {} } }`; production: `403` |
| `PATCH /payments/:id` | Admin | `{ "status":"refunded" }` | `{ "data": { "_id": "...", "status": "refunded" }, "orderPaymentStatus": "unpaid" }` |
| `GET /deliveries` | Admin or customer (own deliveries) | Optional `status`, `order`, `page`, `limit` | Paginated deliveries. |
| `POST /deliveries` | Admin | `{ "order":"<orderId>", "recipientName":"Sita Gurung", "phone":"+977 9800000000", "address":"Lakeside, Pokhara" }` | `201 { "data": { "_id": "...", "status": "pending" } }` |
| `PATCH /deliveries/:id` | Admin | Any of `{ "status":"in_transit", "trackingNumber":"PKR-123", "estimatedDelivery":"2026-12-05T12:00:00.000Z" }`; delivery can be marked delivered only when its order is shipped. | `{ "data": { "_id": "...", "status": "in_transit" } }` |
| `GET /feedback` | Admin; customer sees own feedback | Optional `status`, `product`, `page`, `limit` | Paginated feedback. |
| `GET /feedback/product-ratings` | Admin | — | `{ "data": [{ "productId":"...", "productName":"...", "averagePriceRating":4.5, "averageDeliveryTimeRating":4.8, "feedbackCount":2 }] }` |
| `POST /feedback` | Customer; only for their delivered orders | `{ "order":"<orderId>", "rating":5, "priceRating":4, "deliveryTimeRating":5, "comment":"Arrived safely in Pokhara" }` | `201 { "data": { "_id": "...", "rating": 5, "status": "pending" } }` |
| `PATCH /feedback/:id`, `PUT /feedback/:id` | Admin moderates; customer edits own pending feedback | `{ "status":"published" }` for admin, or `{ "rating":4, "comment":"Updated feedback" }` for the owner. Published/rejected feedback cannot be edited by a customer. | `{ "data": { "_id": "...", "status": "published" }` |

## Supplier purchase requests

| Method and path | Access | Request body / query | Success response |
|---|---|---|---|
| `GET /purchase-orders` | Admin; supplier sees requests addressed to them | Optional `supplier`, `status`, `page`, `limit` | Paginated purchase requests with supplier/product details. |
| `POST /purchase-orders` | Admin | `{ "supplier":"<supplierId>", "product":"<supplierProductId>", "quantity":10, "unitCost":780, "notes":"Please deliver this week" }` | `201 { "data": { "_id": "...", "orderNumber": "PO-...", "status": "requested", "quantity": 10, "totalCost": 7800 } }` |
| `PATCH /purchase-orders/:id/status` | Admin or addressed supplier | Suppliers may set only `{ "status":"accepted" }`. Admins may deliver (receive stock) or cancel requests. Receipt increases stock and records a `StockMovement`. | `{ "data": { "_id": "...", "status": "delivered", "deliveredAt": "..." } }` |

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
| `PUT /settings` | Admin | Any of `{ "companyName":"NK Gupta Stores", "phone":"+977 9800000000", "address":"Pokhara, Nepal", "businessHours":"Sunday-Friday, 09:00-18:00", "notifications":{"lowStock":true,"newOrders":false,"payments":true} }` | `{ "data": { "companyName":"NK Gupta Stores", "notifications": { ... } } }` |
| `POST /uploads` | Admin; multipart form field `image` (JPEG/PNG/WEBP/GIF, up to 5 MB) | Multipart file | `201 { "data": { "url": "/uploads/<filename>", "filename": "...", "size": 12345 } }` |
| `GET /uploads/:filename` | Public static file | — | Image bytes with the matching image content type. |
