# Godavari Tirth

Shops, admin panel and Android counter app for Godavari Tirth, in one repository.

| Folder | What it is |
| --- | --- |
| `packages/shared` | Database schema (Drizzle + Postgres), migrations, seed data, roles, settings, sign-in and money helpers. Used by every app. |
| `apps/web` | Next.js app: the India and abroad shops (coming), the admin panel at `/admin`, and the API. |
| `apps/android` | Expo counter and stall app (coming in milestone 3). |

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
| Settings | Users and devices, approvals, settings, audit log |

Orders, inbox, shipping, counters and money are still marked "soon" in the menu.

## Checks

```bash
pnpm check        # typecheck, lint and tests for every package
```

Tests run against an in-memory Postgres (PGlite), so they need no database.

More: [docs/setup-and-decisions.md](docs/setup-and-decisions.md) covers the open-question defaults, roles, and the VPS plan.
