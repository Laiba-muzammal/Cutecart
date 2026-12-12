
# Contributing to CuteCart

## Workflow

1. Update your local main branch:
   `git checkout main && git pull origin main`

2. Create a feature branch using the task ID:
   `feat/T4.1-catalogue-list`

3. Make small commits with meaningful messages:
   `feat(T4.1): add catalogue list endpoint`

4. Push your branch and open a Pull Request.
   PR title should start with the task ID:
   `[T4.1] Catalogue list endpoint`

5. Get at least one reviewer (your backup partner or another available teammate).
   Shared code also requires M1 review.

6. Merge only when CI passes and the PR is approved.
   Delete the feature branch after merging.

Merge small PRs frequently. Avoid long-lived branches.

## Rules

- `main` is protected. Do not push directly to main.
- Only M2 changes the database schema and migrations.
- Never commit secrets or credentials.
- Commit only `.env.example` files, never actual `.env` files.
- Validate every input with Zod.
- Use parameterised SQL queries only.
- The server calculates prices and totals. Never trust browser-calculated values.
- Never log passwords, tokens or card data.

## API Conventions

- Base path: `/api/v1`
- Use plural resource names: `/products`, `/orders`.
- Success response format: `{ data, meta }`
- Error response format: `{ error: { code, message } }`
- Lists use `page` and `pageSize` (maximum 100).
- Money is represented as a decimal string, e.g. `2500.00` (PKR).
- Dates use ISO 8601 UTC.
- IDs use UUIDs.

## Code Style

- ESLint checks code quality.
- Prettier maintains consistent formatting.
- Husky and lint-staged automatically format staged files with Prettier before commits.

Run manually inside `client/` or `server/`:

`npm run lint`

`npm run format`

## Tests

- Server tests: `cd server && npm test`
- Every task must have passing tests, updated OpenAPI documentation where applicable, and a merged PR.
- Ensure the application can run from a clean clone using Docker Compose, migrations and seed data.
