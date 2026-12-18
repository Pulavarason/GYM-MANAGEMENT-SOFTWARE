# GymOS implementation and security audit

Audit date: 2026-12-18

## Implemented surfaces observed

- Supabase Auth password login, signup, refresh, logout, recovery, and password update routes; server sessions use HTTP-only cookies.
- Gym application intake and platform application review, gym status controls, platform overview, and platform record endpoints.
- A shared tenant-aware data API with resource allowlisting, branch filters, role checks, append-only ledgers, and soft deletion for selected records.
- Member, membership-plan, payment, EMI, attendance/QR, class-booking, staff invitation, notification, reports, settings, and webhook handlers.
- Relational PostgreSQL schema includes operational modules, indexes, composite tenant foreign keys, RLS declarations, and payment/EMI RPCs.
- Owner dashboard now requests aggregate metrics from the dashboard API; owner workspace record reads/writes use API routes rather than browser local storage.
- Finance unit test passes.

## Security findings and limitations

- `lib/supabase.ts` uses `SUPABASE_SERVICE_ROLE_KEY` for all PostgREST database operations. This key is server-side only, but it bypasses PostgreSQL RLS. Authorization therefore depends on each route's predicates and checks; effective database RLS isolation is **not verified**.
- RLS policies in `database/schema.sql` rely on `current_setting('app.gym_id')`. The REST calls do not set that database session variable. Deployments must not assume those policies protect service-role requests.
- Platform operations use the service role after checking `platform_admins`; most gym routes add `gym_id` filters. Every future route must preserve that pattern or move to a transaction-backed DB layer that sets tenant context and runs as a non-bypass role.
- Webhook routes use signatures or tokens for provider authentication, but webhook event tenant binding and provider delivery need integration tests against configured providers.
- Generic resource forms are not comprehensive forms. Several records require related IDs, branch IDs, multiple fields, or dedicated operations; failed required-field writes remain possible.
- The current project does not have a completed distinct staff console and member portal for every requested workflow. Existing portal and console surfaces need full role-by-role review.

## Incomplete or unverified modules

- Complete module-specific create/edit flows, validation, detail views, deletion policy, search/filter/pagination across every entity.
- End-to-end member lifecycle, renewals/freezes/transfers, invoices/receipts, outstanding balances and installment reconciliation.
- Super Admin subscription plan editing, revenue/refunds, complete support/audit/settings workflows and platform analytics.
- Staff role/permission editor UX, payroll lifecycle, leave/shift workflows, and trainer scheduling.
- Member portal profile, payment/EMI history, QR display, plans, progress and bookings.
- Inventory stock movement and sales, equipment maintenance, accounting/income, CRM follow-up, automation execution and exports.
- PostgreSQL RLS must be redesigned/tested with a non-owner, non-BYPASSRLS database role and a trusted tenant-context transaction mechanism.
- Authentication, authorization and cross-tenant integration tests are not yet present.

## Verification performed

- `npm test`: passed (1 finance test).
- `npm run typecheck`: not run successfully; dependencies were absent (`tsc` unavailable).
- `npm run build`: not run successfully; dependencies were absent (`next` unavailable).
- Dependency installation was attempted but stalled without completion in this environment. No production build or live database test is claimed.

## External requirements

- Supabase project URL, anon key, service-role key for current server design, applied schema/RPC migrations, and a platform administrator bootstrap.
- Razorpay merchant keys and webhook secret for live online payment verification.
- Meta WhatsApp Cloud API token, phone number ID, app secret, verification token, approved templates, and member opt-in for messaging.
- QR signing secret for QR passes.
- Device adapter/middleware, HMAC secret, and actual attendance hardware for biometric/device attendance. No biometric device integration can be verified without the supported device and vendor SDK/API.

## Standalone PostgreSQL migration update (2026-12-18)

- Completed a source audit and added `docs/POSTGRESQL-MIGRATION-PLAN.md` before implementation.
- Confirmed the existing application has 30+ API routes coupled to Supabase Auth/PostgREST through `lib/supabase.ts`; platform overview/dashboard contain direct Supabase REST calls too.
- Confirmed `database/schema.sql` is a broad PostgreSQL model inventory with RPCs and Supabase `auth.uid()`/RLS dependencies. No Supabase Storage calls were found.
- Inspected dependencies: Prisma and an Argon2/bcrypt package are not declared.
- Attempted to install `@prisma/client`, `argon2`, and Prisma CLI. The package installation stalled without output and was interrupted; `package.json` and `package-lock.json` therefore remain unmodified.
- No Prisma schema, custom auth implementation, or route migration has been completed. Supabase remains a required runtime dependency. No data has been moved or discarded.
- Reason: package registry access/dependency installation is unavailable or stalled in this execution environment. Continuing route migration without installable/generatable Prisma client would leave an unbuildable half-migration. Migration plan documents the compatibility and data-preservation gates.
- Verification for this phase: source inventory only. No standalone PostgreSQL `DATABASE_URL` was available, so no DB migration, seed, CRUD, auth, tenant-isolation, or data-preservation test was performed.

## Prisma dependency installation diagnosis (2026-12-18)

- Runtime/toolchain: Node v26.14.0, npm 11.21.3.
- npm registry is the default `https://registry.npmjs.org/`; no npm proxy is configured; retry count 2, fetch timeout 300000 ms.
- Current declared dependencies are installed and `npm ls --depth=0` reports no missing/invalid dependencies. Prisma, Prisma Client, and Argon2 are not installed.
- No concurrent install process was present.
- Both direct package registry probes fail at DNS resolution (`Could not resolve host: registry.npmjs.org`). Exact blocker: restricted network/DNS from this environment. No package conflict evidence was found.
- No installation retry was made after diagnosis. Project package files remain unchanged by the attempts. The actual migration remains unstarted; PostgreSQL schema, custom auth, data preservation and route migration are still outstanding.

## npm registry connectivity recheck

- User reported DNS resolution working in their environment.
- Recheck in this workspace still fails: `nslookup` returns socket operation not permitted; `curl` reports registry host cannot be resolved; npm metadata lookup did not return and was cancelled.
- This is an execution-environment networking restriction or discrepancy, not established npm package availability. No installation was attempted, no dependency files changed, and actual migration remains pending registry access.

## PostgreSQL migration progress (2026-12-18)

- User-provided local dependencies are visible: Prisma CLI/client v6.19.3 and Argon2 0.45.3. No installation was repeated.
- Created `prisma/schema.prisma` based on the existing schema inventory: 60 mapped table models and both PostgreSQL enums. `prisma format` and `prisma validate` passed with a placeholder DATABASE_URL.
- `prisma generate` failed due `EROFS` updating Prisma's shared engine cache under `/home/pulavarason/.cache/prisma/...`; attempting a `/tmp` cache override did not redirect the path. Generated Prisma Client availability is not verified.
- Schema is not yet parity-complete: relation fields, all constraints/indexes and native SQL routine mappings require review. Existing SQL remains authoritative.
- Authentication and API route migration have not started; Supabase remains in use. No database credentials were available, so no PostgreSQL connection, migration, seed, CRUD, or data-preservation test was run.

## Standalone PostgreSQL implementation progress (2026-12-18)

### Implemented in this phase

- Prisma 6.19.3 and Argon2 0.45.3 were already present in `node_modules`; no dependency install was repeated.
- Prisma engine-cache failure was resolved by copying the already installed engine artifacts from the read-only shared cache into `/tmp/gymos-prisma-home/.cache/prisma/...` and running the CLI with that HOME. Prisma Client generation then succeeded locally.
- Added/expanded Prisma schema to map the original SQL table inventory (60 models), PostgreSQL enums, and auth session/reset-token tables. Schema format and validation pass. Existing original SQL stays the source of truth for FKs, checks, indexes, and RPC behavior.
- Added a PostgreSQL baseline migration from the existing SQL DDL/functions, excluding Supabase-only RLS/role blocks, plus an auth session migration for password hash/session/reset tables.
- Added a reusable Prisma client, Argon2id password helpers, opaque SHA-256 token-hash sessions, session expiration/revocation, and wired registration/login/logout to the new PostgreSQL auth path.
- Added guarded development seed and updated `.env.example`, README, and migration plan.

### Verification

- Prisma schema validate: passed (using placeholder URL; no DB connection implied).
- Prisma Client generation: passed with local engine cache copied to writable `/tmp`.
- Automated tests: 2 passed (finance and auth crypto/token primitives). These do not test database-backed auth or tenant isolation.
- TypeScript: `npm run typecheck` passed.
- Production build: `npm run build` passed.
- No PostgreSQL `DATABASE_URL` was supplied; migrations, seed, session persistence, relationships, and application workflows against PostgreSQL remain untested.

### Still incomplete / not safe for production cutover

- Most application API routes still use `lib/supabase.ts` and Supabase PostgREST/Auth. Direct Supabase REST calls remain in analytics/platform handlers.
- Password reset delivery and legacy user migration are not yet implemented against the new auth system. Existing Supabase password hashes cannot be imported; users need a reset/invitation migration plan.
- Prisma mapping is not yet relation-complete in Prisma Client; original SQL baseline retains database FKs/checks/indexes/functions, but Prisma relations and model constraints need parity review.
- No actual data export/import, PostgreSQL integration tests, two-tenant tests, or end-to-end module tests have run.
- Supabase has intentionally not been removed. Full migration acceptance criteria are not met.

## Continued migration work (2026-12-18)

- `lib/dbRequest` now delegates legacy table/query calls through a Prisma-backed compatibility bridge (`lib/prisma-rest.ts`) rather than Supabase PostgREST. It maps the existing resource path/filter grammar to Prisma delegates and allow-lists the four existing SQL business RPCs. This is an interim compatibility adapter, not a claim that every operation/relationship has semantic parity.
- PostgreSQL-backed registration/login/logout and hashed sessions remain enabled. Prisma actor resolution and permission lookup support the new session cookie.
- Verification after this work: finance/auth primitive tests pass (2 tests); TypeScript passes; Prisma validation passes; production build passes.
- No `DATABASE_URL` for an actual PostgreSQL server was supplied. These checks use schema validation/build and do not demonstrate runtime DB connectivity, CRUD, session persistence, or tenant isolation.
- Supabase removal remains incomplete: legacy Auth helper endpoints (recovery/refresh/password and administrative invitations) and direct Supabase REST calls in platform/analytics remain. `console.tsx`, health/config, and legacy compatibility helpers still contain Supabase references. Supabase has not been removed.
- Risks: compatibility bridge currently ignores requested select projections/relationship embedding and some PostgREST operators/headers; bulk writes, conflict-upsert semantics, compound identifiers and business RPC behavior require parity tests and fixes. The database schema still needs relation/constraint parity work. Do not deploy this hybrid as a completed migration.

## Local PostgreSQL migration update (latest)

### Implemented

- Replaced `lib/supabase.ts` with `lib/server.ts`; no application source API route calls Supabase Auth or PostgREST. `dbRequest` is now a Prisma compatibility adapter, and platform/tenant analytics call Prisma directly.
- Replaced Supabase password recovery, password update, refresh, and invitation operations with PostgreSQL reset tokens, Argon2id credentials, rotating opaque sessions, and transactional user/role provisioning. Local development returns explicit setup links when no mail key is configured; production requires Resend configuration.
- Removed Supabase RLS/auth policies from the active standalone `database/schema.sql` and baseline migration. Preserved the original data tables and business routines. Added missing `(gym_id,id)` unique keys required by existing composite foreign keys.
- Expanded Prisma schema with model mappings, SQL-derived unique constraints, and Prisma relation fields for SQL foreign keys. Added a platform-admin option to the dev seed and migration lock file.
- Health endpoint checks actual Prisma/PostgreSQL connectivity; workspace setup text describes local PostgreSQL.

### Tests and actual local DB status

- `npm test`: passed, 2 tests (finance and auth crypto primitives).
- `npm run typecheck`: passed.
- `prisma validate`: passed.
- `prisma generate`: passed with locally installed Prisma 6.19.3 engines.
- `npm run build`: passed.
- `npm run db:migrate` against `localhost:5432`: failed with Prisma P1001 (connection refused).
- `psql`, `postgres`, `pg_ctl`, and `pg_isready` are absent; no PostgreSQL process/socket is present. `sudo` cannot elevate because this execution environment sets `no new privileges`. No `.env`/DATABASE_URL exists. Therefore migrations, database CRUD, auth/session persistence, app API flows, and restart persistence have NOT been verified.

### Supabase removal status

- Runtime source under `app/` and `lib/` and local `.env.example` no longer references Supabase. `lib/supabase.ts` was removed.
- Historical architecture/audit text may mention the former provider; it is not imported or called by the app.
- No Supabase Storage use was found. Existing Supabase data export/import has not been performed.

### Remaining blockers / risks

- Install and start PostgreSQL on the actual Ubuntu laptop (this sandbox cannot use apt/systemd/sudo), create the `gymos` role/database, set `.env`, then apply migrations and run seeded account/API tests.
- Existing records have not been exported from the former Supabase database. Supabase Auth password hashes are not portable; users require password reset/invitation.
- Prisma adapter still needs live tests for relation-select compatibility, PostgreSQL filter conversions, mutation rollback, and each API workflow. The existing two tests are not database integration tests.
- Payment, WhatsApp, email in production, QR signing and biometric adapters require their provider credentials/hardware. These are not simulated.
- The project is not yet verified ready for local use because the local PostgreSQL service is absent in this execution environment.

## Local readiness verification (2026-12-18)

- Rechecked the application source, `package.json`, and `package-lock.json`: no Supabase client/package, Supabase REST URL, Auth helper, or Supabase environment variable is referenced by the runtime. Historical migration notes and README text still name Supabase to explain the migration/data-import status.
- `npm test`: passed (2 files: auth crypto primitives and finance calculations; no DB-backed tests).
- `npm run typecheck`: passed.
- `npm run db:validate`: passed.
- `npm run build`: passed on Next.js 15.5.31.
- `npm run lint`: not available; it launches Next's interactive ESLint setup because this project has no ESLint dependency/configuration, then exits without linting.
- `npm run dev` was attempted with both the default host and `127.0.0.1`; this execution sandbox rejects listening on port 3000 with `EPERM`. Thus a local HTTP page/health endpoint could not be exercised here. This is an environment restriction, separate from the PostgreSQL blocker.
- `npm run db:migrate` was attempted against `127.0.0.1:5432` and failed with Prisma P1001 (connection refused). `psql`, `postgres`, `pg_ctl`, `pg_isready`, Docker, and Podman are unavailable in this environment. There is no `.env` or configured `DATABASE_URL`.
- Consequently, local PostgreSQL installation/startup, applying migrations, seeding, database CRUD, real registration/login, session persistence, role/tenant authorization, module APIs, and persistence across restart remain unverified. The app is **not ready for complete local use** until a PostgreSQL server is installed and the DB-backed verification suite is run.
- No local PostgreSQL credentials or existing Supabase export were available. No legacy data has been migrated. Supabase Auth password hashes require a reset/invitation process; external email, payments, WhatsApp, and biometric hardware remain separately configured integrations.
- During this final review, fixed the Prisma compatibility bridge so `select` projections and nested relation selections are translated to Prisma selects and returned under their requested relation names. This restores role/workspace and platform gym relationship response shapes and prevents restricted member list projections from silently returning every column. TypeScript, unit tests, Prisma validation, and production build passed after the change; live query behavior still requires PostgreSQL.
- The bridge is still a compatibility layer: PostgREST expression coverage, transaction behavior, and conflict semantics have not all been verified against a live database. The two existing test files do not exercise API/database workflows.

## Local Platform Admin provisioning (2026-12-18)

- Confirmed the application uses a separate `platform_admins` row with role `super_admin`; session resolution sets `actor.platformRole` from this row, and platform authorization is separate from Gym Owner roles.
- Added `npm run db:create-platform-admin -- <email>` and documented it in README. It loads the local `.env`, permits only loopback PostgreSQL, refuses production, prompts for the password without echo, hashes with Argon2id, creates/repairs the `super_admin` record transactionally, does not promote an existing non-platform account, and revokes sessions when resetting an existing Platform Admin. The operation is idempotent by normalized email and unique database constraints.
- Syntax check, TypeScript check, schema validation, and existing unit tests pass. The supplied email was confirmed as `admin@gmail.com`; the supplied password is accepted by the local script, with a warning because it is development-only and shorter than the recommended 12 characters.
- Account creation and actual login verification were not completed in this execution environment. `.env` points at `localhost:5432`, but PostgreSQL cluster `18/main` is stopped (`pg_isready` returns no response), `prisma migrate status` fails with P1001, and the provisioning command correctly exits before prompting or changing records. Start PostgreSQL on the Ubuntu machine, run the command, then verify via `/api/auth/login`/`/api/auth/me` in the running app.
- Clarified the owner onboarding flow in `/apply` and README. The application is pending review and has no owner password until approval. The Platform Admin approval screen now shows/copies the one-time development password setup link returned by the API (or confirms email delivery when configured). TypeScript check passes; live approval, email, password reset, and owner login remain unverified while PostgreSQL is unavailable.
