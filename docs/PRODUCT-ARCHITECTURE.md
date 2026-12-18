# GymOS product architecture

## Product boundary

GymOS is a multi-tenant business operations product with four workspaces: platform operations, gym owner, gym staff, and member self-service. Each operational record belongs to exactly one `gym_id`; branch-scoped records additionally belong to `branch_id`. A gym owner can operate multiple branches in that gym. A chain requiring separate legal/business tenants can link gyms through an organization record in a later phase.

## User journeys

1. A prospect submits a gym application → platform review queue → approval provisions a tenant and owner invite → owner configures branches, plans, roles, and branding.
2. Owner/staff registers a member → selects a plan and branch → creates membership and receivable → records one or more payments or installment schedule → receipt and event history are generated.
3. Member checks in by QR/manual/device event → server validates membership, tenant, branch access, and duplicate window → attendance event is recorded and optional messaging is queued.
4. Owner configures class, trainer, and automation rules → members book sessions → attendance and delivery outcomes are captured.
5. Owner reviews collections, receivables, expenses, attendance, retention, and branch comparisons in reports; exports are permission checked and audited.
6. Member signs in → sees their own membership, ledger, visit history, plans, bookings, notices, and support requests.

## Route map

- `/` role-aware workspace home (current build: owner demo shell)
- `/platform/*` platform administration: overview, applications, gyms, plans, revenue, support, settings, audit
- `/workspace/*` gym operations: overview, members, memberships, billing, attendance, trainers, programs, classes, staff, CRM, expenses, inventory, equipment, branches, reports, automations, support, settings
- `/portal/*` member self-service: home, membership, payments, attendance, training, classes, notices, support
- `/auth/*` sign in, invite acceptance, password recovery, MFA
- `/apply` public gym registration

## Tenant and security architecture

PostgreSQL is the system of record. Every tenant-owned table carries `gym_id`; RLS is enabled and policies compare that value with a verified server-side tenant context. Never accept tenant identity or permission claims from request body/query parameters. Authentication resolves a user’s platform role or gym membership server-side. Branch access is an additional scope check. Platform administrators use separate platform role grants and audited cross-tenant operations. Use soft deletion for business records, immutable ledger/audit events, signed short-lived file URLs, rate limits, MFA, secure session rotation, and encrypted backups. Biometric payloads are not stored; device adapters normalize signed events into minimal attendance records.

## Permission matrix (initial defaults)

| Capability | Platform admin | Owner | Reception | Trainer | Accountant | Branch manager | Member |
|---|---|---|---|---|---|---|---|
| Cross-gym administration | All, audited | — | — | — | — | — | — |
| Tenant profile/plans | Support actions, audited | Manage | — | — | — | Limited branch profile | Read public profile |
| Members | Support view, audited | All branches | Create/read/update assigned scope | Assigned members only | Read limited billing identity | Assigned branch | Own record |
| Memberships | Support view, audited | Manage | Create/read/renew | Read assigned context | Read | Branch scope | Own/read |
| Payments/invoices | Platform subscription ledger | Manage | Collect/receipt | — | Manage | Branch scope | Own/read/pay |
| Attendance | Device support | Manage | Check-in/reports | Assigned members | — | Branch scope | Own/read |
| Training/classes | — | Manage | Booking support | Assigned plans/sessions | — | Branch scope | Own plans/bookings |
| HR/payroll/expenses | — | Manage | — | Own sessions only | Financial management | Branch scope | — |
| Roles/audit/settings | Platform roles | Manage tenant grants | — | — | — | Limited delegation | Own preferences |

Permissions are capability grants, not role-name checks. Owners can tune role grants; the backend enforces every operation.

## Relational model

Core tenancy: `organizations`, `gyms`, `branches`, `users`, `gym_users`, `roles`, `permissions`, `role_permissions`, `user_roles`, `platform_admins`, `gym_settings`.
Subscriptions: `subscription_plans`, `gym_subscriptions`, `subscription_invoices`, `platform_transactions`, `gym_applications`.
Members/finance: `members`, `member_documents`, `membership_plans`, `memberships`, `membership_history`, `payments`, `payment_transactions`, `invoices`, `emi_schedules`, `emi_installments`.
Operations: `attendance`, `attendance_devices`, `attendance_device_events`, `trainers`, `trainer_assignments`, `workout_plans`, `exercises`, `workout_sessions`, `diet_plans`, `fitness_assessments`, `fitness_progress`, `classes`, `class_bookings`, `staff`, `staff_attendance`, `employee_shifts`, `leave_requests`, `payroll`.
Business operations: `leads`, `follow_ups`, `expenses`, `expense_categories`, `inventory`, `products`, `suppliers`, `equipment`, `notifications`, `notification_templates`, `automation_rules`, `automation_logs`, `support_tickets`, `audit_logs`.

All entities use UUID primary keys, `created_at`/`updated_at`, tenant foreign keys, indexed tenant/time and tenant/status access paths, and explicit constraints for money, date ranges, uniqueness, and state transitions. Ledger records are append-only. Schema migration lives in `database/schema.sql`; it is a starting schema and must be reviewed against deployment-specific authentication/RLS setup.

## API shape

Server route handlers use `/api/v1/{resource}` with schemas validated at the boundary. Tenant and actor context comes from the authenticated session. Use idempotency keys for payment and device ingestion, cursor pagination, explicit field selection, audit events, and outbox jobs for notifications. External callbacks verify signatures. Background workers handle reminders, retries, exports, and device synchronization.

## Integration boundaries

WhatsApp Cloud API needs Meta business setup, approved templates, credentials, consent, and callback URL. Payment collection needs a supported gateway merchant account and verified webhooks. Email/SMS need provider accounts. Biometric devices require vendor SDK/API or local gateway and gym-side network setup; cloud reachability is not assumed. File storage, PDF/export workers, job queue, monitoring, backups, and MFA delivery need deployment services. Until configured and verified, adapters remain disabled and the UI must say so.

## Phased delivery

1. Tenant auth, application review, provisioning, roles, platform/owner/staff shells.
2. Member, plan, membership lifecycle, ledger, invoices, installments.
3. Attendance and QR, device adapter boundary, trainer, workout, diet.
4. Messaging, automation, CRM, classes, workforce.
5. Expenses/accounting, inventory/equipment, branches, analytics and exports.
6. Member portal, mobile refinements, privacy/security review, integration and deployment verification.

Each phase is usable on its own, backed by migrations and permission checks. External services are explicitly gated by credentials and operational verification.
