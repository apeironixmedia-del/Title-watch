# Title Watch

Satellite monitoring for land in Nigeria. Owners add plots from their survey plan coordinates.
The monitoring team compares archive satellite images of each plot, logs checks, and alerts the owner
when something changes (clearing, sand-filling, fencing, building).

The product name is a placeholder. Change it in `src/lib/brand.ts`, together with the plans and prices.

## What is in it

- **Website** (`src/app/(site)`): landing page, pricing, FAQ, free-check lead form, privacy and terms (both drafts).
- **Owner portal** (`/app`): sign up, add plots (survey coordinates in Minna / UTM, drawing or a pin),
  plot status, check history, printable reports, a private document vault, and lawyer or surveyor requests.
- **Operator console** (`/ops`): every plot on a map, an imagery workbench (archive search,
  side-by-side compare, logging a check), leads, clients and team roles, and partner settings.

## Stack

- Next.js 16 (App Router, Cache Components)
- Postgres with Drizzle ORM
- Better Auth (email and password)
- Vercel Blob (private) for documents
- Resend for email
- Leaflet with Esri World Imagery and the Wayback archive

## Run locally

```bash
cp .env.example .env.local   # fill DATABASE_URL and BETTER_AUTH_SECRET at least
npm install
npm run db:migrate
npm run dev
```

Sign up with an email listed in `ADMIN_EMAILS` to get the operator console.

## Database changes

Edit `src/lib/db/schema.ts`, then run `npm run db:generate`. Migrations also run on every `npm run build`,
when `DATABASE_URL` is set.

## Before launch

- Imagery: commercial use of Esri basemaps needs an ArcGIS Location Platform account (or another licensed imagery source).
- Payments (Paystack) are not wired yet.
- Privacy policy and terms need a lawyer's review (NDPA 2023).
