# GymOS standalone PostgreSQL migration plan

## Audit snapshot

- Next.js 15 App Router with API routes under `app/api`; React/TypeScript frontend.
- PostgreSQL data model currently exists as `database/schema.sql` (gyms, branches, users, roles/permissions, memberships, finance, attendance, training, classes, staff/payroll, CRM, expenses, inventory/equipment, notifications/automation, platform operations, audit, support, payment intents).
- Supabase Auth + PostgREST are centralized in `lib/supabase.ts`, but most API handlers depend directly on `authRequest`, `adminAuthRequest`, and `dbRequest` semantics. Platform aggregates also call Supabase REST directly.
- No Supabase Storage usage found in application source.
- Current Supabase-specific elements include PostgREST URL/query grammar, Supabase Auth signup/invite/recovery/refresh, `auth.uid()` and `authenticated` roles, RLS policies, PostgreSQL functions/RPCs, and Supabase service-role credentials.
- Existing `gym_id` foreign keys, composite foreign keys, indexes and financial functions must be preserved. Existing deployed data must be exported/imported; schema creation alone is not a data migration.

## Migration sequence

1. Inventory every route and query; keep a compatibility matrix from PostgREST table/RPC calls to Prisma models/operations.
2. Add Prisma CLI/client, PostgreSQL datasource, Prisma models for all current SQL entities and migration baseline. Retain PostgreSQL-native constraints/indexes and use SQL migrations for functions/triggers not expressible in Prisma.
3. Add secure credentials, Argon2id hashes, opaque random sessions stored hashed in PostgreSQL, expiry/revocation, password-reset tokens, and auth endpoints. Avoid browser-readable session tokens and password exposure.
4. Add reusable server actor resolution and authorization for platform, gym, staff and member roles. Resolve gym/branch from session membership and ignore client tenant IDs except as a selection that is revalidated.
5. Replace REST/PostgREST access by route families: auth/provisioning; shared CRUD; finance/EMI; attendance/QR; platform; reports/settings/notifications; signed webhooks.
6. Remove Supabase env/config/helpers and SQL RLS/auth.uid dependencies after every route and webhook uses Prisma with an explicit trusted actor or signed provider identity.
7. Add two-tenant authorization tests and DB integration tests, data migration/export/import instructions, seed data, then verify test/typecheck/lint/build.

## Compatibility and data preservation

- Keep the existing SQL schema as the source inventory; Prisma migration baseline must represent it rather than replace it with a reduced model.
- For existing deployments, take a consistent PostgreSQL dump before migration and import into the standalone database. Existing Supabase Auth users require a password-reset/invitation flow because Auth password hashes are not portable to this custom auth implementation.
- Payment, WhatsApp, email and device integrations remain provider-specific; their credentials and signatures are independent of Supabase.

## Verification gates

- Each migrated route must have equivalent behavior and tenant-scoped authorization tests.
- Database integration tests require a disposable PostgreSQL `DATABASE_URL`; they must test Gym A/Gym B read/write/delete isolation and role denials.
- No production cutover or data-preservation claim until a real source export and target import are tested.

## Package installation diagnosis (2026-12-18)

- Node.js: `v26.14.0`; npm: `11.21.3`.
- npm registry: `https://registry.npmjs.org/`; proxy and HTTPS proxy are unset; retry count is 2 and fetch timeout is 300000 ms.
- `npm ls --depth=0` succeeds and shows the declared Next/React/TypeScript dependency set is installed with no reported missing or invalid dependencies. Prisma, `@prisma/client`, and Argon2 are absent.
- Process inspection found no concurrent npm, Prisma, or Node install process.
- Direct registry checks with curl fail immediately with `Could not resolve host: registry.npmjs.org` for both Prisma and Argon2 package URLs. This environment has restricted network/DNS, not a detected package-version conflict or active install lock.
- Do not retry npm installation here until registry DNS/network access is provided. Once available, install in one bounded command and verify lockfile consistency before coding against generated Prisma APIs.

## Registry recheck (2026-12-18)

The user reported successful DNS resolution externally. Rechecked from this workspace: `nslookup registry.npmjs.org` fails with `socket(): Operation not permitted`; `curl -I https://registry.npmjs.org/@prisma%2fclient` fails with `Could not resolve host`; `npm view prisma version` did not return before cancellation. Thus registry connectivity is still unavailable in this execution environment (likely network sandbox restriction). No install was attempted and no package files were modified. Resume dependency installation when this workspace has outbound registry access.

## Prisma schema implementation progress

- Locally available Prisma CLI/client v6.19.3 and Argon2 0.45.3 are confirmed in `node_modules`; no install was run.
- Added `prisma/schema.prisma` with PostgreSQL datasource, GymStatus/MemberStatus enums, and scalar models mapped to the existing 60 SQL table declarations. Composite primary keys were added for join/ledger tables where identified.
- `prisma format` and `prisma validate` pass against the schema using a placeholder URL; no database connection is implied.
- Client generation is blocked by `EROFS` while Prisma tries to update its shared engine cache under `/home/pulavarason/.cache/prisma/...`. Setting `PRISMA_ENGINES_CACHE_DIR=/tmp/...` did not change the failing path. The generated client is therefore not verified.
- Important current limitation: generated models map existing columns, but relation navigation fields, all SQL unique/index/FK constraints, and SQL-native routines are not fully represented in Prisma yet. Keep `database/schema.sql` authoritative until parity is finished. No production database was migrated and no route has been switched to Prisma.

## Implementation progress update (2026-12-18)

Prisma Client generation was fixed offline: Prisma attempts to mutate its engine cache under the read-only home path, and a `/tmp` HOME alone caused a network fetch. Copying the already-installed Prisma engine cache tree into `/tmp/gymos-prisma-home/.cache/prisma` and invoking Prisma with that HOME allowed `prisma generate` to succeed without package installation or network access.

Added the initial mapped Prisma schema, SQL baseline migration (existing DDL/business functions, Supabase RLS blocks excluded), custom Argon2id registration/login, opaque hashed PostgreSQL sessions and revocation, Prisma singleton, development seed, PostgreSQL env template, and setup notes. Typecheck, Prisma validation/client generation, test suite (2 tests), and production build passed. These checks did not connect to a PostgreSQL server.

Migration remains staged: most non-auth route families still call Supabase APIs; Prisma relation parity, password reset delivery, all route conversions, frontend flow review, tenant integration tests, and source-to-target data import remain outstanding. Supabase must stay enabled until those gates pass.

## Shared database/auth implementation progress (2026-12-18)

- Added `lib/prisma-rest.ts`, an interim compatibility adapter that routes existing table/query API calls through Prisma delegates and restricts SQL routine invocation to the existing payment/EMI/provisioning/class-booking allowlist. `dbRequest` now uses the adapter, so those calls no longer send PostgREST HTTP requests.
- New Argon2id registration/login/logout and hashed database sessions are active for the new `gymos-pg-session`; existing Supabase auth cookie remains as legacy fallback for routes not yet migrated.
- Tests (2), typecheck, Prisma validate, and production build pass. No database-backed operation was tested because DATABASE_URL points only to a placeholder during validation/build.
- Remaining route migration includes Supabase Auth recovery/refresh/password/admin invitations and direct Supabase REST fetches in platform/analytics. Compatibility adapter needs coverage for select/embed, conflict handling, filters, and transactions before it can be considered equivalent. Continue family-by-family and remove the legacy fallback only after cutover tests pass.

## Local application migration update (latest)

- App API database access is now Prisma-backed; no Supabase Auth/PostgREST calls or Supabase package imports remain under runtime `app/`/`lib/`. Removed old `lib/supabase.ts`; server actor, role permission, auditing, database compatibility, and API errors now live in `lib/server.ts`.
- Recovery/update password, session refresh, staff/member invitations and platform application approval use local PostgreSQL records and Argon2id. Resend is used only for configured reset email delivery; development without Resend returns a setup link explicitly.
- Rebuilt standalone SQL baseline from full SQL schema without Supabase `auth.uid()`/`current_setting` policies or provider roles. Prisma schema now has relations derived from schema foreign keys and unique criteria; added composite uniques missing from parent tables that existing composite references need.
- Local code checks pass: 2 tests, TypeScript, Prisma validation, Prisma generation, production build.
- Local PostgreSQL is not installed/running in this execution environment (`psql`, `postgres`, `pg_ctl`, `pg_isready` absent; no socket/process). Prisma migrate deploy was attempted and fails with P1001 at localhost:5432. `sudo` elevation is blocked by `no new privileges`, so cannot install/start service here. No database-backed app verification can honestly be claimed.
- Next local step: use the Ubuntu commands in README to install/start PostgreSQL, set `.env`, run migration and seed, then run database integration tests for auth/CRUD/tenant isolation and fix any runtime issues. Existing Supabase data has not been copied.

## Local verification refresh (2026-12-18)

- Confirmed again that the runtime source and lockfile contain no Supabase SDK, REST endpoint, or Auth dependency. PostgreSQL access is through Prisma; this establishes source migration, not that the application has been exercised against a live database.
- Latest checks: `npm test` passed (2 tests), `npm run typecheck` passed, `npm run db:validate` passed, and `npm run build` passed.
- `npm run lint` cannot run non-interactively because ESLint and an ESLint config are not installed; `next lint` presents its setup prompt.
- `npm run dev` was attempted on the default host and loopback; the execution sandbox denies binding port 3000 (`EPERM`), so no local HTTP/API flow was exercised.
- Re-attempted `prisma migrate deploy` at `127.0.0.1:5432`; it fails with P1001. No PostgreSQL server/client or container runtime is available in this workspace, and no `.env`/`DATABASE_URL` is configured.
- The migration remains unverified at the database/application level: no schema application, seed, CRUD, authentication/session, cross-tenant, module workflow, or restart-persistence tests have run against PostgreSQL. Do not mark the local app ready until those tests pass on the Ubuntu machine with PostgreSQL running.
- Final code-only improvement: the Prisma compatibility bridge now translates scalar projections and nested relation selections (including the existing role/workspace and platform gym relation queries) to Prisma selects and maps relation keys back to the expected API response. This avoids dropping relation data and returning unrequested fields from handlers that specify a restricted projection. Typecheck, 2 unit tests, schema validation, and production build pass after the change. Because PostgreSQL is unavailable, actual API result shapes, transaction/conflict semantics, and tenant CRUD remain unverified.
