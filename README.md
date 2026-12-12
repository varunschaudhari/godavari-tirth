# Godavari Tirth

Shops, admin panel and Android counter app for Godavari Tirth, in one repository.

| Folder | What it is |
| --- | --- |
| `packages/shared` | Database schema (Drizzle + Postgres), migrations, seed data, roles, settings, sign-in and money helpers. Used by every app. |
| `apps/web` | Next.js app: the India shop at `/`, the admin panel at `/admin`, and the API. The abroad shop comes later. |
| `apps/android` | Expo counter and stall app. |

## Run it on your computer

Needs Node 22, pnpm 10 and Postgres 16.

```bash
pnpm install
cp .env.example .env          # then set DATABASE_URL
createdb godavari
export DATABASE_URL=postgres://USER@localhost:5432/godavari
pnpm db:migrate               # creates all tables
pnpm db:seed -- --demo        # 8 launch packs, locations, settings, and demo logins (dev only)
pnpm dev                      # http://localhost:3000/admin
```

`--demo` prints six demo logins once (example.com addresses and 99999 phone numbers). It refuses to run when `NODE_ENV=production`.

## Real logins

There are no real accounts in the code. Make the first owner from the server with:

```bash
pnpm --filter @gt/shared user:create -- --name "Varun" --role owner --email you@example.com
pnpm --filter @gt/shared user:create -- --name "Counter 1" --role counter_staff --phone 98xxxxxxxx --location AMN-COUNTER --language mr
```

It prints a first password and a 4-digit PIN once. The person must set a new password at first sign-in. After the first owner exists, add everyone else from **Admin → Users and devices**.

## Admin screens so far

| Area | Screens |
| --- | --- |
| Catalogue | Packs with their bill of materials and prices (price changes wait for the other owner's approval), packing materials with receive and count corrections |
| Production | Water collections (accept or flag), batches with the four QC checks and lab report, printable batch labels, packing runs |
| Stock | Packs by place with days of cover, every movement behind a number, transfers (draft, send, receive with breakage and shortfall, call back), places (add, edit, close, reopen) |
| Counters | Live counters (today's cash, UPI, bills and packs per counter, staff on shift, each phone's last sync and queue, switch off a lost phone), day closes with expected versus counted cash, UPI and stock, approve or query, bill and UPI settings |
| Settings | Users and devices, approvals, settings, audit log |

Orders, inbox, shipping and money are still marked "soon" in the menu.

## India shop

The shop for godavaritirth.in is at `/`: home with the Amrit Snan countdown, all packs with filters, product pages,
cart, checkout, order tracking, batch lookup, about, corporate quote form and policy pages. Marathi by default, with
Hindi and English from the header.

- Checkout: mobile number with a one-time code, delivery address in India, optional WhatsApp and email updates, then
  payment. Prepaid only. Prices always come from the server, never from the browser.
- Payments sit behind one interface. With Razorpay test keys in `.env` it uses Razorpay Checkout in test mode. With no
  keys and `PAYMENTS_FAKE_SECRET` set, it uses a fake payment page on our own site, for development.
- One-time codes: nothing sends them yet (that needs a WhatsApp template or an SMS account). For development set
  `OTP_SHOW_CODE=1` and the code shows on the checkout page.
- Policy, about and corporate texts are drafts, marked on the page, until your CA and lawyer approve them.
- A creator or video link `/r/CODE` remembers the campaign for checkout (the number of days is a setting).

To try a whole order on your computer:

```bash
PAYMENTS_FAKE_SECRET=dev OTP_SHOW_CODE=1 pnpm dev   # then open http://localhost:3000
```

Packs show as out of stock until packed stock is at the Nashik unit.

## Counter app (Android)

`apps/android` is the Expo app for the Amalner counter (and later the ghat stalls and the collection crew lead).
Staff sign in with phone number and PIN; after the first sign-in on a phone it also works with no network.
Sales, the day's opening and close, and water logs queue on the phone (SQLite) and go to the server in order when
the network is back; each has an id made on the phone, so nothing is stored twice.

- Screens: sign in, open day (count packs and cash), sell (big pack buttons, cash or UPI QR with the amount, optional
  WhatsApp number), bill (Bluetooth print, WhatsApp), today and sync status, receive stock, close day (expected versus
  counted), log water (crew lead), settings (language, printer, switch staff, sign out).
- Marathi by default, Hindi and English in Settings. Printed bills are in English, because cheap thermal printers
  have no Marathi letters; the WhatsApp bill is in Marathi.
- Printers: 58 mm or 80 mm paper, over classic Bluetooth (paired in Android settings) or Bluetooth Low Energy.
- One day per counter: if two phones at Amalner open the day, the second joins the first one's day.

```bash
cd apps/android
pnpm test            # cart, bills, printer bytes, UPI link, sync queue
pnpm typecheck
EXPO_OFFLINE=1 pnpm bundle:check   # builds the JavaScript bundle, no phone needed
```

Building the APK needs an Expo account (EAS Build, free tier is enough):
`npx eas build --profile preview --platform android`, then install the APK on each phone and set the server
address on the sign-in screen (or `extra.apiBaseUrl` in `app.json` before building). Bluetooth printing only
works in this build, not in Expo Go.

## Checks

```bash
pnpm check        # typecheck, lint and tests for every package
```

Tests run against an in-memory Postgres (PGlite), so they need no database.

More: [docs/setup-and-decisions.md](docs/setup-and-decisions.md) covers the open-question defaults, roles, and the VPS plan.
