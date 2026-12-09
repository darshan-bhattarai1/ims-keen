# NK Gupta Stores: 10-minute demo

Use the seeded demo database. The seed command prints the demo customer password and admin login path once. The development admin defaults to `admin@example.com` / `Admin123!`; use local demo credentials only.

| Time | Demo |
| --- | --- |
| **0:00–1:00** | Open the storefront as a guest. Point out the desktop navigation and mobile shortcuts, open Categories, choose Cookware, then return to Shop All. Browse campaigns, new arrivals, top sellers, and brands. Open a product and show its public price and stock label. |
| **1:00–2:00** | Register with a name, email, phone, and password at `/register`, then sign in. Open cookware, select a size variant, and show how the SKU, image, price, and availability update. Review the product specifications and care information. |
| **2:00–3:00** | Switch the display currency among NPR, INR, and USD. Add a variant to the cart, update quantity, and review the item total. Explain that exchange rates are manual and order totals remain NPR. |
| **3:00–4:00** | Continue to checkout, enter a Pokhara delivery address, select cash on delivery, and place the order. The order total and variant price are calculated by the API. |
| **4:00–5:00** | Open Order history and view the order timeline. Visit Profile, Addresses, Wishlist, Recently viewed, Messages, Returns, Product requests, and Notifications. Send a short message to the store. |
| **5:00–6:00** | Open `/admin/login` in a separate session and sign in as the admin. Reply to the customer message, then locate the new order in the admin order list. |
| **6:00–7:00** | Open the order and move it through processing and shipped. Return to the customer order page and refresh to show the updated timeline. |
| **7:00–8:00** | Mark the order delivered. As the owning customer, open the order and select **Invoice**. Confirm that it opens in a new tab, displays NPR totals, and prints from the invoice's **Print** control or the browser print command. |
| **8:00–9:00** | Open admin reports, review sales and inventory, and export a CSV. Return to the customer account and submit a return request for an eligible delivered item. |
| **9:00–10:00** | Review active, upcoming, and expired campaigns in admin tools. In Store settings, upload a sponsored image, add a headline and optional destination, and save; verify it appears in the For You Sponsored section. Adjust a display currency rate and confirm storefront prices convert while order and invoice currency remain NPR. |

## Demo notes

- Seeded orders, payments, delivery states, feedback, and messages are available for quick browsing; the checkout step creates a separate order to follow through the workflow.
- Use the customer password printed once by `npm run seed` for seeded customer accounts.
- Online payments are simulated and do not charge a payment method. Currency conversions are display-only and do not use a live exchange-rate feed.
- A customer can view or download an invoice only for their own order; administrators can view invoices for all orders.
