# GymOS local development

GymOS is a Next.js application backed by standalone PostgreSQL and Prisma. Supabase has been removed from the application runtime. Authentication uses Argon2id password hashes and revocable, opaque PostgreSQL sessions.

## Requirements

- Node.js 20 or newer and npm.
- PostgreSQL 15 or newer running on the same Ubuntu machine.
- Dependencies from `package-lock.json` installed with `npm ci` (the current workspace already has them installed).

## Install and start local PostgreSQL on Ubuntu

In a local Ubuntu terminal (outside a restricted Codex container), install/start PostgreSQL:

```sh
sudo apt update
sudo apt install postgresql postgresql-contrib
sudo systemctl enable --now postgresql
pg_isready
```

Create a local login and database. Replace the example password with a strong local password:

```sh
sudo -u postgres psql
```

At the `psql` prompt:

```sql
CREATE ROLE gymos LOGIN PASSWORD 'replace-with-a-local-password';
CREATE DATABASE gymos OWNER gymos;
\q
```

Copy `.env.example` to `.env` and set `DATABASE_URL` to match your local password, for example:

```dotenv
DATABASE_URL="postgresql://gymos:replace-with-a-local-password@localhost:5432/gymos?schema=public"
APP_URL="http://localhost:3000"
```

Do not commit `.env` or put database credentials in `NEXT_PUBLIC_*` variables.

## Apply schema and start GymOS

From the project directory:

```sh
npm run db:validate
npm run db:generate
npm run db:migrate
npm run dev
```

Open <http://localhost:3000>. `GET /api/health` reports whether PostgreSQL responds. The initial migration creates the existing GymOS domain schema, keys, constraints, indexes and financial/class booking SQL functions, followed by auth session/reset tables. Use a fresh local database for the baseline migration. Existing Supabase data has not been exported/imported by this repository; back up and separately migrate any records you need to preserve.

## Development accounts

Optional development seed creates a development gym owner, and optionally a platform admin. Seeding is refused in production and never overwrites an existing account.

```sh
ALLOW_DEMO_SEED=true \
DEMO_OWNER_PASSWORD='choose-a-password-at-least-12-chars' \
DEMO_PLATFORM_ADMIN_EMAIL='platform@example.test' \
DEMO_PLATFORM_ADMIN_PASSWORD='choose-another-12-char-password' \
npm run db:seed
```

If `DEMO_PLATFORM_ADMIN_*` variables are omitted, only the owner account/workspace is created. Use the generated credentials to sign in at `/login`. Do not use seed credentials for a real gym.

### Create or reset the local Platform Admin

Use this dedicated idempotent command to create a Platform Admin without creating a gym owner. It prompts for the password twice without echoing it, hashes it with Argon2id, and creates the `platform_admins` record with role `super_admin`. Re-running it for an existing Platform Admin resets that password and revokes existing sessions. It refuses to promote an email already used by a Gym Owner, Staff member, or Member. It only permits a local PostgreSQL URL and refuses `NODE_ENV=production`.

```sh
npm run db:create-platform-admin -- admin@gmail.com
```

Sign in at <http://localhost:3000/login>. Platform Admin users are redirected to `/platform`. A password shorter than 12 characters is accepted to match local login policy, but should only be used for development and replaced before any non-local use.

### Gym application and owner password setup

Submitting `/apply` creates a pending gym application; it does not create an owner login or set a password. A Platform Admin approves it from `/platform` → **Applications** → **Approve & invite owner**. In local development without Resend, the platform screen displays the one-time setup link after approval. Open/share that link, set an owner password of at least 12 characters, then sign in at `/login` using the email from the gym application. When Resend is configured, the setup link is sent to that email instead.

## Password recovery and invitations

With no mail provider configured in development, recovery and invitation APIs return a one-time setup link in their response, intended only for local testing. In production, set `RESEND_API_KEY`, `EMAIL_FROM`, and `APP_URL` so reset links are delivered by email; never expose recovery tokens in production responses.

## Optional integrations

- Razorpay: `RAZORPAY_KEY_ID`, `RAZORPAY_KEY_SECRET`, `RAZORPAY_WEBHOOK_SECRET`.
- WhatsApp Cloud API: `WHATSAPP_CLOUD_TOKEN`, `WHATSAPP_PHONE_NUMBER_ID`, `WHATSAPP_VERIFY_TOKEN`, `WHATSAPP_APP_SECRET`.
- QR attendance: `QR_ATTENDANCE_SECRET`.
- Biometric/device adapter: `DEVICE_EVENT_HMAC_SECRET` plus a supported device or local vendor middleware.

These integrations remain disabled until configured. No payment, message, or hardware event is simulated as successful.

## Walk-in to member checkout

Add a walk-in in **Leads & CRM**, set a follow-up date, and use **Join** on the lead when they sign up. **Plan catalog** → **Add starter packages** creates 1 month (₹2,000), 3 months (₹4,999), 6 months (₹6,999), and yearly (₹9,999) packages. The join screen can verify a student ID card and apply a staff-entered percentage discount, add monthly PT charges, and record any amount collected by cash, UPI, card, POS, bank transfer, or cheque. A partial payment leaves the membership pending with its remaining balance in the membership total.

If an email address is supplied and `RESEND_API_KEY` is configured, GymOS sends a welcome email at checkout. It also schedules a seven-day expiry email. To deliver due expiry emails, configure `NOTIFICATION_CRON_SECRET` and call `POST /api/notifications/dispatch-scheduled` once a day with `Authorization: Bearer <NOTIFICATION_CRON_SECRET>`. Without the email key or a daily scheduler, the message is not delivered automatically. WhatsApp/SMS delivery still requires its provider credentials and approved templates.

## Checks

```sh
npm test
npm run typecheck
npm run db:validate
npm run build
```

For actual database CRUD/auth checks, PostgreSQL must be running and `.env` must point to it. The compatibility API adapter routes legacy handlers through Prisma during the ongoing module-by-module cleanup; features with provider-specific requirements still need end-to-end local verification.
