# Setup and decisions

## Open questions: defaults in use

Every default below is a setting (Admin → Settings), so it can change without new code. Changes marked *second owner* wait for the other owner to confirm.

| # | Question | Default now | Setting key |
| --- | --- | --- | --- |
| 1 | Online pack size for the ₹19 Kumbh Prasad | Packs of 5 | `kumbh_prasad_online_pack_size` |
| 2 | Profit split | Mandir 25%, Anand 25%, Ashaparth 50% (to confirm with the CA) | `profit_share` (second owner) |
| 3 | How Ashish shows in the split | Under Ashaparth's share | `profit_share.ashaparthMembers` |
| 4 | Amazon fulfilment | Easy Ship (stock stays in Nashik) | `amazon_fulfilment` |
| 5 | Counter UPI | One static QR per counter | `counter_upi_mode` |
| 6 | Abroad prices | Fixed price per currency, set by owners | `abroad_pricing` |
| 7 | Pre-order certificate | A5, Marathi + English, no trust endorsement | `certificate` |
| 8 | Partner sales entry | Partners report their own sales | `partner_sales_entry` |
| 9 | CA access | Same read-only view as a shareholder | `ca_access` |
| 10 | Name cut-off for bath-day pre-orders | 7 days before the bath day | `preorder_name_cutoff_days` |

Payments stay in **test mode** (`payment_mode`) until the firm is registered and Razorpay live keys are added; switching to live needs the second owner.

## Roles

| Role | Signs in on | Can |
| --- | --- | --- |
| Owner (Varun, Ashish) | Web | Everything, including users, settings, prices and money |
| Shareholder (Mandir, Anand) | Web | Read home, orders, stock, counters, reports and their own profit share |
| Operations manager | Web | Orders, production, stock, shipping, counters |
| Packer | Web | Packing and shipping |
| Inbox agent | Web | WhatsApp/Instagram inbox and orders |
| Counter staff | Android | Sell at their counter, close the day |
| Stall supervisor | Android | Ghat stall rounds and sales |
| Crew lead | Android | Log water collections |
| Partner | Web | Their own consignment stock and dues |

Counter staff, stall supervisors, crew leads and partners only see the locations on their login.

Sign-in rules: passwords of 10+ characters with letters and a number; 5 wrong tries lock the login for 15 minutes; sessions last 7 days; a password reset signs the person out everywhere. Every change to users, prices, stock, settings and money goes in the audit log, without passwords or PINs.

## Money and stock

- Money is stored as whole paise (or cents) with its currency, never as decimals.
- Times are stored in UTC and shown in India time.
- Stock is never a stored number. Every movement (packing, transfer, sale, write-off) is a row, and the `stock_levels` view adds them up per item, batch and location.
- Batch codes look like `GT-261212-A` (India date + letter).

### Water to pack

1. A crew lead logs a collection; the stock team accepts it or flags a problem.
2. A batch takes litres from accepted collections. Its empty bottles leave Nashik stock and the filled bottles wait in **QC hold**.
3. All four checks (look and smell, fill level, seal and leak, label) must pass before the batch can pass. Passed bottles go back to the Nashik unit; failed ones go to **write-off** with a reason.
4. Amrit Snan water stays in batches of its own bath day and is the only water allowed in the Amrit Snan Day pre-order pack.
5. A packing run uses the pack's bill of materials: bottles from one batch plus caps, labels, prasad and boxes. The packs keep the batch code.

### Transfers

- A draft moves nothing. Sending takes stock from the sending place oldest batch first and holds it **in transit**.
- Receiving puts what arrived at the receiving place. Broken and missing units go to write-off, and a note is needed. Staff at the receiving place can receive from the Android app; the stock team can from the admin.
- A sent transfer can be called back; its stock returns to the sending place. A received transfer can't be undone, so send a new one back.
- A place can't close while it holds stock or has a transfer open.
- Numbers look like `TR-261212-001`.

### Counter app

- The phone keeps the catalogue, counter prices, its place's stock and the open day, so selling never needs the network.
- A sale made offline is real even if the server shows too little stock (a transfer not yet received); the shortfall
  shows at the day close.
- The day belongs to the counter, not the phone. A second phone that opens the day offline joins the open day when
  it syncs, and its sales and close count in that day.
- UPI: the QR is the business UPI id with the bill amount filled in, made on the phone (works offline). Staff tick
  "UPI received" after seeing the payment; the day's UPI total is checked against the bank at close. Empty UPI id in
  settings means cash only.
- WhatsApp bill: opens WhatsApp on the counter phone with the bill typed in; staff press send. Sending from the
  business number through the WhatsApp Business API comes with the inbox work.
- Printer: 58 mm (32 characters a line) or 80 mm (48 characters a line, paper cut after each bill), chosen per
  phone in Settings, so per counter. Both kinds of Bluetooth work: classic Bluetooth (pair the printer once in
  Android's Bluetooth settings, then pick it under "Paired printers"; most 80 mm counter printers) and Bluetooth Low
  Energy (found by "Search nearby"). Classic Bluetooth uses a small native module in `apps/android/modules/bt-classic`.
- A staff member's sign-in on a phone lasts 30 days. Offline sign-in checks the PIN saved (hashed) on the phone.
- Not built yet from the spec's app screens: pre-order at the counter, photo of the count sheet, the supervisor's
  stall round, and the crew lead's video.

### India shop and orders

- Order numbers look like `GTO-261213-001` (date in India time).
- An order is placed as unpaid, then paid by Razorpay Checkout or a payment link. The payment is matched by the
  provider's order or link id and its amount; a webhook and the checkout page can both mark it paid, only once.
  A payment for the wrong amount is not accepted and shows on the order for a person to check.
- Payment mode (test or live) is a setting. Live needs live keys; test mode needs Razorpay test keys, or the fake
  provider in development. Orders placed in test mode are marked as test orders.
- Payment links stay open 3 days.
- Delivery charge: ₹60, free from ₹499 (Assumption; a setting). Prices include GST.
- Kumbh Prasad sells online only in packs of the size set in settings.
- Stock for the shop is the Nashik unit's packed stock minus orders that are paid but not packed yet. Pre-orders
  don't use stock until their bath day's water is packed.
- Packing takes packs oldest batch first, and records the batch codes on the order. A pre-order only takes a batch
  of its own bath day that passed QC.
- Checkout codes: 6 digits, 10 minutes, at most 3 codes per number in 10 minutes and 5 tries per code. After a code
  is checked, checkout has 30 minutes to finish, once.
- Order updates (paid, shipped, out for delivery, delivered) are queued per order only if the buyer ticked
  WhatsApp or email. They are sent once the WhatsApp Business account and an email sender exist.
- Corporate quotes need at least 25 boxes (Assumption) and land as quote requests for the team.
- Translations are simple dictionaries in `apps/web/lib/shop-i18n.ts` (Marathi, Hindi, English); product names
  come from each pack's Marathi, Hindi and English names.

## Server (VPS) plan

Nothing is deployed yet; this waits for you.

1. Ubuntu with Node 22, pnpm, Postgres 16 and nginx.
2. `pnpm install --frozen-lockfile && pnpm db:migrate && pnpm --filter @gt/web build`.
3. Run `node apps/web/.next/standalone/apps/web/server.js` under systemd (or pm2) with `DATABASE_URL`, `PORT=3000`, `NODE_ENV=production`.
4. nginx in front with HTTPS (Let's Encrypt) for the shop and admin domains.
5. Daily `pg_dump` to a second disk or off-site storage, kept 30 days.
