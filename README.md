# CuteCart

CuteCart is a multi-tenant online stationery marketplace. Many independent stores (tenants) sell on one platform. Customers browse, add to cart, pay and receive orders. Sellers manage their own products and orders. Admins run the whole platform.

## Tech stack

| Layer    | Technology                                   |
| -------- | -------------------------------------------- |
| Frontend | React, Vite, React Query, Tailwind           |
| Backend  | Node.js, Express (modular monolith)          |
| Database | PostgreSQL 16 (row-level security per store) |
| Jobs     | pg-boss (runs on PostgreSQL)                 |
| Email    | Mailpit (local development)                  |
| Tests    | Vitest, Playwright, k6, OWASP ZAP            |

## Folder structure

```
client/   React + Vite frontend
server/   Express API, migrations, seeds, tests
docs/     Database docs, ADRs, diagrams, runbook
.github/  CI workflows and PR template
```

## Requirements

- Node.js 22 LTS
- Docker Desktop
- Git

## Quick start (local development)

Start the database and email catcher, then run the apps on your machine:

```bash
# 1. Start PostgreSQL and Mailpit
docker compose -f docker-compose.db.yml up -d

# 2. Backend
cd server
cp .env.example .env        # Windows: copy .env.example .env
npm install
npm run db:migrate
npm run db:seed
npm run dev                 # http://localhost:5000

# 3. Frontend (new terminal)
cd client
npm install
npm run dev                 # http://localhost:5173
```

Mailpit inbox: http://localhost:8025

A single `docker compose up` that starts everything is coming in T1.3.

## Useful server commands

| Command                   | What it does                        |
| ------------------------- | ----------------------------------- |
| `npm run db:migrate`      | Apply database migrations           |
| `npm run db:migrate:down` | Roll back the last migration        |
| `npm run db:seed`         | Seed tenants, users and sample data |
| `npm test`                | Run the server tests                |

## Team rules

- `main` is protected. No direct pushes. Every change goes through a pull request.
- Branch names: `feat/T4.1-catalogue-list`. PR titles start with the task ID: `[T4.1] Catalogue list endpoint`.
- Every PR needs one reviewer (your backup partner). Shared code also needs M1's review.
- Only M2 changes the database schema. Ask M2 for new tables or columns.
- Never commit secrets. Commit only `.env.example` files.
- The server enforces permissions and calculates prices. The browser is never trusted.

## API rules

- Base path `/api/v1`, plural names such as `/products`, `/orders`
- Success: `{ data, meta }`. Error: `{ error: { code, message } }`
- Lists use `page` and `pageSize` (maximum 100)
- Money is a decimal string like `2500.00` with currency PKR
- Dates are ISO 8601 in UTC. IDs are UUIDs.

## Documentation

- Database: [docs/database/](docs/database/)
- Decisions (ADRs): `docs/adr/`
- Diagrams: `docs/diagrams/`

## Team

| Member | Area                                           |
| ------ | ---------------------------------------------- |
| M1     | Tech lead, DevOps, documentation, QA           |
| M2     | Database, search, background jobs              |
| M3     | Identity, security, tenant and admin           |
| M4     | Catalogue, inventory, product data, storefront |
| M5     | Cart, checkout, orders, customer account       |
| M6     | Payments, fulfillment, notifications, UX       |
