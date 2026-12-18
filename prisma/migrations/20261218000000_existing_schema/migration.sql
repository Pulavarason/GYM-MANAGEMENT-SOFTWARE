-- Standalone PostgreSQL baseline from database/schema.sql.
-- PostgreSQL schema foundation for standalone GymOS. Tenant access is resolved by server-side application authorization.
CREATE EXTENSION IF NOT EXISTS pgcrypto;
CREATE TYPE gym_status AS ENUM ('pending','trial','active','suspended','cancelled');
CREATE TYPE member_status AS ENUM ('active','inactive','expired','frozen','suspended','pending_payment','trial','cancelled');

CREATE TABLE gyms (
 id uuid PRIMARY KEY DEFAULT gen_random_uuid(), name text NOT NULL, slug text NOT NULL UNIQUE,
 status gym_status NOT NULL DEFAULT 'pending', owner_name text NOT NULL, email text NOT NULL,
 phone text NOT NULL, whatsapp text, address jsonb NOT NULL DEFAULT '{}', gst_number text,
 category text, logo_key text, approved_at timestamptz, created_at timestamptz NOT NULL DEFAULT now(),
 updated_at timestamptz NOT NULL DEFAULT now(), deleted_at timestamptz
);
CREATE TABLE branches (
 id uuid PRIMARY KEY DEFAULT gen_random_uuid(), gym_id uuid NOT NULL REFERENCES gyms(id), name text NOT NULL,
 code text NOT NULL, address jsonb NOT NULL DEFAULT '{}', timezone text NOT NULL DEFAULT 'Asia/Kolkata',
 is_active boolean NOT NULL DEFAULT true, created_at timestamptz NOT NULL DEFAULT now(), updated_at timestamptz NOT NULL DEFAULT now(),
 UNIQUE(gym_id, code), UNIQUE(gym_id,id)
);
CREATE TABLE users (
 id uuid PRIMARY KEY, email text NOT NULL UNIQUE, full_name text NOT NULL, phone text,
 created_at timestamptz NOT NULL DEFAULT now(), updated_at timestamptz NOT NULL DEFAULT now(), disabled_at timestamptz
);
CREATE TABLE gym_users (
 gym_id uuid NOT NULL REFERENCES gyms(id), user_id uuid NOT NULL REFERENCES users(id), branch_id uuid,
 status text NOT NULL DEFAULT 'invited' CHECK(status IN ('invited','active','disabled')),
 created_at timestamptz NOT NULL DEFAULT now(), PRIMARY KEY(gym_id,user_id),
 FOREIGN KEY(gym_id,branch_id) REFERENCES branches(gym_id,id)
);
CREATE TABLE roles (id uuid PRIMARY KEY DEFAULT gen_random_uuid(), gym_id uuid REFERENCES gyms(id), name text NOT NULL, is_system boolean NOT NULL DEFAULT false, UNIQUE(gym_id,name));
CREATE TABLE permissions (key text PRIMARY KEY, description text NOT NULL);
CREATE TABLE role_permissions (role_id uuid REFERENCES roles(id) ON DELETE CASCADE, permission_key text REFERENCES permissions(key), PRIMARY KEY(role_id,permission_key));
CREATE TABLE user_roles (gym_id uuid, user_id uuid, role_id uuid REFERENCES roles(id), PRIMARY KEY(gym_id,user_id,role_id), FOREIGN KEY(gym_id,user_id) REFERENCES gym_users(gym_id,user_id));
CREATE TABLE platform_admins (user_id uuid PRIMARY KEY REFERENCES users(id), role text NOT NULL, mfa_enrolled_at timestamptz, created_at timestamptz NOT NULL DEFAULT now());
CREATE TABLE subscription_plans (id uuid PRIMARY KEY DEFAULT gen_random_uuid(), name text NOT NULL, prices jsonb NOT NULL DEFAULT '{}', limits jsonb NOT NULL DEFAULT '{}', modules jsonb NOT NULL DEFAULT '[]', active boolean NOT NULL DEFAULT true, created_at timestamptz NOT NULL DEFAULT now());
CREATE TABLE gym_subscriptions (id uuid PRIMARY KEY DEFAULT gen_random_uuid(), gym_id uuid NOT NULL REFERENCES gyms(id), plan_id uuid REFERENCES subscription_plans(id), status text NOT NULL, period_start date, period_end date, created_at timestamptz NOT NULL DEFAULT now());
CREATE TABLE gym_applications (id uuid PRIMARY KEY DEFAULT gen_random_uuid(), gym_name text NOT NULL, owner_name text NOT NULL, email text NOT NULL, phone text NOT NULL, payload jsonb NOT NULL DEFAULT '{}', status text NOT NULL DEFAULT 'submitted', reviewed_by uuid REFERENCES users(id), reviewed_at timestamptz, created_at timestamptz NOT NULL DEFAULT now());

CREATE TABLE members (
 id uuid PRIMARY KEY DEFAULT gen_random_uuid(), gym_id uuid NOT NULL REFERENCES gyms(id), branch_id uuid NOT NULL,
 member_number text NOT NULL, full_name text NOT NULL, email text, phone text NOT NULL, whatsapp text,
 date_of_birth date, gender text, address jsonb NOT NULL DEFAULT '{}', emergency_contact jsonb NOT NULL DEFAULT '{}',
 medical_notes text, fitness_goals text, status member_status NOT NULL DEFAULT 'active', joined_on date NOT NULL DEFAULT CURRENT_DATE,
 assigned_trainer_id uuid, referral_source text, notes text, created_at timestamptz NOT NULL DEFAULT now(),
 updated_at timestamptz NOT NULL DEFAULT now(), deleted_at timestamptz,
 FOREIGN KEY(gym_id,branch_id) REFERENCES branches(gym_id,id), UNIQUE(gym_id,member_number), UNIQUE(gym_id,id)
);
CREATE INDEX members_tenant_status ON members(gym_id,status) WHERE deleted_at IS NULL;
CREATE INDEX members_tenant_branch ON members(gym_id,branch_id,created_at DESC);
CREATE TABLE membership_plans (id uuid PRIMARY KEY DEFAULT gen_random_uuid(), gym_id uuid NOT NULL REFERENCES gyms(id), name text NOT NULL, duration_days integer NOT NULL CHECK(duration_days>0), price numeric(12,2) NOT NULL CHECK(price>=0), tax_rate numeric(5,2) NOT NULL DEFAULT 0, rules jsonb NOT NULL DEFAULT '{}', active boolean NOT NULL DEFAULT true, created_at timestamptz NOT NULL DEFAULT now(), UNIQUE(gym_id,id));
CREATE TABLE memberships (id uuid PRIMARY KEY DEFAULT gen_random_uuid(), gym_id uuid NOT NULL, member_id uuid NOT NULL, plan_id uuid NOT NULL, branch_id uuid NOT NULL, status text NOT NULL, starts_on date NOT NULL, ends_on date NOT NULL, total numeric(12,2) NOT NULL CHECK(total>=0), created_at timestamptz NOT NULL DEFAULT now(), updated_at timestamptz NOT NULL DEFAULT now(), CHECK(ends_on>=starts_on), FOREIGN KEY(gym_id,member_id) REFERENCES members(gym_id,id), FOREIGN KEY(gym_id,plan_id) REFERENCES membership_plans(gym_id,id), FOREIGN KEY(gym_id,branch_id) REFERENCES branches(gym_id,id), UNIQUE(gym_id,id));
CREATE INDEX memberships_expiry ON memberships(gym_id,ends_on) WHERE status='active';
CREATE TABLE payments (id uuid PRIMARY KEY DEFAULT gen_random_uuid(), gym_id uuid NOT NULL REFERENCES gyms(id), member_id uuid NOT NULL, membership_id uuid, amount numeric(12,2) NOT NULL CHECK(amount>0), currency char(3) NOT NULL DEFAULT 'INR', method text NOT NULL, status text NOT NULL, idempotency_key text, external_reference text, paid_at timestamptz, created_at timestamptz NOT NULL DEFAULT now(), FOREIGN KEY(gym_id,member_id) REFERENCES members(gym_id,id), UNIQUE(gym_id,idempotency_key));
CREATE TABLE emi_schedules (id uuid PRIMARY KEY DEFAULT gen_random_uuid(), gym_id uuid NOT NULL REFERENCES gyms(id), membership_id uuid NOT NULL, frequency text NOT NULL, created_at timestamptz NOT NULL DEFAULT now(), FOREIGN KEY(gym_id,membership_id) REFERENCES memberships(gym_id,id), UNIQUE(gym_id,id));
CREATE TABLE emi_installments (id uuid PRIMARY KEY DEFAULT gen_random_uuid(), gym_id uuid NOT NULL REFERENCES gyms(id), schedule_id uuid NOT NULL, installment_no integer NOT NULL, due_on date NOT NULL, amount numeric(12,2) NOT NULL CHECK(amount>0), amount_paid numeric(12,2) NOT NULL DEFAULT 0 CHECK(amount_paid>=0 AND amount_paid<=amount), status text NOT NULL, UNIQUE(schedule_id,installment_no), FOREIGN KEY(gym_id,schedule_id) REFERENCES emi_schedules(gym_id,id));
CREATE TABLE invoices (id uuid PRIMARY KEY DEFAULT gen_random_uuid(), gym_id uuid NOT NULL REFERENCES gyms(id), member_id uuid NOT NULL, invoice_number text NOT NULL, amounts jsonb NOT NULL, issued_at timestamptz NOT NULL DEFAULT now(), UNIQUE(gym_id,invoice_number), FOREIGN KEY(gym_id,member_id) REFERENCES members(gym_id,id));
CREATE TABLE attendance_devices (id uuid PRIMARY KEY DEFAULT gen_random_uuid(), gym_id uuid NOT NULL REFERENCES gyms(id), branch_id uuid NOT NULL, name text NOT NULL, adapter text NOT NULL, status text NOT NULL DEFAULT 'unconfigured', last_seen_at timestamptz, config jsonb NOT NULL DEFAULT '{}', FOREIGN KEY(gym_id,branch_id) REFERENCES branches(gym_id,id));
CREATE TABLE attendance (id uuid PRIMARY KEY DEFAULT gen_random_uuid(), gym_id uuid NOT NULL REFERENCES gyms(id), branch_id uuid NOT NULL, member_id uuid NOT NULL, device_id uuid REFERENCES attendance_devices(id), method text NOT NULL, checked_in_at timestamptz NOT NULL DEFAULT now(), checked_out_at timestamptz, source_event_id text, FOREIGN KEY(gym_id,branch_id) REFERENCES branches(gym_id,id), FOREIGN KEY(gym_id,member_id) REFERENCES members(gym_id,id), UNIQUE(gym_id,source_event_id));
CREATE TABLE audit_logs (id uuid PRIMARY KEY DEFAULT gen_random_uuid(), gym_id uuid REFERENCES gyms(id), actor_id uuid REFERENCES users(id), action text NOT NULL, entity_type text NOT NULL, entity_id uuid, metadata jsonb NOT NULL DEFAULT '{}', created_at timestamptz NOT NULL DEFAULT now());
CREATE TABLE support_tickets (id uuid PRIMARY KEY DEFAULT gen_random_uuid(), gym_id uuid REFERENCES gyms(id), requester_id uuid REFERENCES users(id), subject text NOT NULL, category text NOT NULL, status text NOT NULL DEFAULT 'open', assigned_to uuid REFERENCES users(id), created_at timestamptz NOT NULL DEFAULT now(), updated_at timestamptz NOT NULL DEFAULT now());
CREATE TABLE notifications (id uuid PRIMARY KEY DEFAULT gen_random_uuid(), gym_id uuid REFERENCES gyms(id), recipient_id uuid REFERENCES users(id), channel text NOT NULL, template_key text, status text NOT NULL, payload jsonb NOT NULL DEFAULT '{}', provider_id text, attempts integer NOT NULL DEFAULT 0, last_error text, scheduled_at timestamptz, sent_at timestamptz, created_at timestamptz NOT NULL DEFAULT now());

-- Operational modules. These use explicit tenant keys and scoped foreign keys.
CREATE TABLE trainers (id uuid PRIMARY KEY DEFAULT gen_random_uuid(), gym_id uuid NOT NULL REFERENCES gyms(id), user_id uuid REFERENCES users(id), branch_id uuid NOT NULL, qualifications jsonb NOT NULL DEFAULT '[]', specializations jsonb NOT NULL DEFAULT '[]', experience_years integer NOT NULL DEFAULT 0 CHECK(experience_years>=0), compensation jsonb NOT NULL DEFAULT '{}', availability jsonb NOT NULL DEFAULT '{}', active boolean NOT NULL DEFAULT true, created_at timestamptz NOT NULL DEFAULT now(), FOREIGN KEY(gym_id,branch_id) REFERENCES branches(gym_id,id), UNIQUE(gym_id,id));
ALTER TABLE members ADD CONSTRAINT members_trainer_fk FOREIGN KEY(gym_id,assigned_trainer_id) REFERENCES trainers(gym_id,id);
CREATE TABLE trainer_assignments (id uuid PRIMARY KEY DEFAULT gen_random_uuid(), gym_id uuid NOT NULL REFERENCES gyms(id), trainer_id uuid NOT NULL, member_id uuid NOT NULL, starts_on date NOT NULL, ends_on date, created_at timestamptz NOT NULL DEFAULT now(), FOREIGN KEY(gym_id,trainer_id) REFERENCES trainers(gym_id,id), FOREIGN KEY(gym_id,member_id) REFERENCES members(gym_id,id));
CREATE TABLE exercises (id uuid PRIMARY KEY DEFAULT gen_random_uuid(), gym_id uuid REFERENCES gyms(id), name text NOT NULL, category text NOT NULL, instructions text, media_key text, created_at timestamptz NOT NULL DEFAULT now());
CREATE TABLE workout_plans (id uuid PRIMARY KEY DEFAULT gen_random_uuid(), gym_id uuid NOT NULL REFERENCES gyms(id), member_id uuid NOT NULL, trainer_id uuid, name text NOT NULL, schedule jsonb NOT NULL DEFAULT '[]', starts_on date, ends_on date, created_at timestamptz NOT NULL DEFAULT now(), FOREIGN KEY(gym_id,member_id) REFERENCES members(gym_id,id), FOREIGN KEY(gym_id,trainer_id) REFERENCES trainers(gym_id,id));
CREATE TABLE workout_sessions (id uuid PRIMARY KEY DEFAULT gen_random_uuid(), gym_id uuid NOT NULL REFERENCES gyms(id), plan_id uuid NOT NULL REFERENCES workout_plans(id), member_id uuid NOT NULL, completed_at timestamptz, exercise_results jsonb NOT NULL DEFAULT '[]', notes text, FOREIGN KEY(gym_id,member_id) REFERENCES members(gym_id,id));
CREATE TABLE diet_plans (id uuid PRIMARY KEY DEFAULT gen_random_uuid(), gym_id uuid NOT NULL REFERENCES gyms(id), member_id uuid NOT NULL, author_id uuid REFERENCES users(id), name text NOT NULL, meals jsonb NOT NULL DEFAULT '[]', targets jsonb NOT NULL DEFAULT '{}', starts_on date, ends_on date, created_at timestamptz NOT NULL DEFAULT now(), FOREIGN KEY(gym_id,member_id) REFERENCES members(gym_id,id));
CREATE TABLE fitness_assessments (id uuid PRIMARY KEY DEFAULT gen_random_uuid(), gym_id uuid NOT NULL REFERENCES gyms(id), member_id uuid NOT NULL, assessed_by uuid REFERENCES users(id), assessed_at timestamptz NOT NULL DEFAULT now(), metrics jsonb NOT NULL DEFAULT '{}', notes text, FOREIGN KEY(gym_id,member_id) REFERENCES members(gym_id,id));
CREATE TABLE fitness_progress (id uuid PRIMARY KEY DEFAULT gen_random_uuid(), gym_id uuid NOT NULL REFERENCES gyms(id), member_id uuid NOT NULL, recorded_at timestamptz NOT NULL DEFAULT now(), weight_kg numeric(6,2), body_fat_pct numeric(5,2), measurements jsonb NOT NULL DEFAULT '{}', photo_key text, FOREIGN KEY(gym_id,member_id) REFERENCES members(gym_id,id));
CREATE TABLE classes (id uuid PRIMARY KEY DEFAULT gen_random_uuid(), gym_id uuid NOT NULL REFERENCES gyms(id), branch_id uuid NOT NULL, trainer_id uuid, name text NOT NULL, capacity integer NOT NULL CHECK(capacity>0), schedule jsonb NOT NULL DEFAULT '{}', active boolean NOT NULL DEFAULT true, FOREIGN KEY(gym_id,branch_id) REFERENCES branches(gym_id,id), FOREIGN KEY(gym_id,trainer_id) REFERENCES trainers(gym_id,id), UNIQUE(gym_id,id));
CREATE TABLE class_bookings (id uuid PRIMARY KEY DEFAULT gen_random_uuid(), gym_id uuid NOT NULL REFERENCES gyms(id), class_id uuid NOT NULL, member_id uuid NOT NULL, session_at timestamptz NOT NULL, status text NOT NULL DEFAULT 'booked', created_at timestamptz NOT NULL DEFAULT now(), FOREIGN KEY(gym_id,class_id) REFERENCES classes(gym_id,id), FOREIGN KEY(gym_id,member_id) REFERENCES members(gym_id,id), UNIQUE(class_id,member_id,session_at));
CREATE TABLE staff (id uuid PRIMARY KEY DEFAULT gen_random_uuid(), gym_id uuid NOT NULL REFERENCES gyms(id), user_id uuid REFERENCES users(id), branch_id uuid NOT NULL, designation text NOT NULL, employment_status text NOT NULL DEFAULT 'active', salary_terms jsonb NOT NULL DEFAULT '{}', joined_on date, emergency_contact jsonb NOT NULL DEFAULT '{}', created_at timestamptz NOT NULL DEFAULT now(), FOREIGN KEY(gym_id,branch_id) REFERENCES branches(gym_id,id));
CREATE TABLE staff_attendance (id uuid PRIMARY KEY DEFAULT gen_random_uuid(), gym_id uuid NOT NULL REFERENCES gyms(id), staff_id uuid NOT NULL REFERENCES staff(id), branch_id uuid NOT NULL, clock_in timestamptz NOT NULL, clock_out timestamptz, source text NOT NULL DEFAULT 'manual', FOREIGN KEY(gym_id,branch_id) REFERENCES branches(gym_id,id));
CREATE TABLE employee_shifts (id uuid PRIMARY KEY DEFAULT gen_random_uuid(), gym_id uuid NOT NULL REFERENCES gyms(id), staff_id uuid NOT NULL REFERENCES staff(id), branch_id uuid NOT NULL, starts_at timestamptz NOT NULL, ends_at timestamptz NOT NULL, FOREIGN KEY(gym_id,branch_id) REFERENCES branches(gym_id,id), CHECK(ends_at>starts_at));
CREATE TABLE leave_requests (id uuid PRIMARY KEY DEFAULT gen_random_uuid(), gym_id uuid NOT NULL REFERENCES gyms(id), staff_id uuid NOT NULL REFERENCES staff(id), starts_on date NOT NULL, ends_on date NOT NULL, reason text, status text NOT NULL DEFAULT 'pending', reviewed_by uuid REFERENCES users(id), CHECK(ends_on>=starts_on));
CREATE TABLE payroll (id uuid PRIMARY KEY DEFAULT gen_random_uuid(), gym_id uuid NOT NULL REFERENCES gyms(id), staff_id uuid NOT NULL REFERENCES staff(id), period_start date NOT NULL, period_end date NOT NULL, gross numeric(12,2) NOT NULL CHECK(gross>=0), deductions numeric(12,2) NOT NULL DEFAULT 0 CHECK(deductions>=0), paid_at timestamptz, reference text, CHECK(period_end>=period_start));
CREATE TABLE leads (id uuid PRIMARY KEY DEFAULT gen_random_uuid(), gym_id uuid NOT NULL REFERENCES gyms(id), branch_id uuid NOT NULL, name text NOT NULL, phone text NOT NULL, email text, source text, interested_plan_id uuid, assigned_to uuid REFERENCES users(id), status text NOT NULL DEFAULT 'new', follow_up_at timestamptz, notes text, created_at timestamptz NOT NULL DEFAULT now(), FOREIGN KEY(gym_id,branch_id) REFERENCES branches(gym_id,id), FOREIGN KEY(gym_id,interested_plan_id) REFERENCES membership_plans(gym_id,id));
CREATE TABLE follow_ups (id uuid PRIMARY KEY DEFAULT gen_random_uuid(), gym_id uuid NOT NULL REFERENCES gyms(id), lead_id uuid NOT NULL REFERENCES leads(id), actor_id uuid REFERENCES users(id), channel text NOT NULL, outcome text, notes text, occurred_at timestamptz NOT NULL DEFAULT now());
CREATE TABLE expense_categories (id uuid PRIMARY KEY DEFAULT gen_random_uuid(), gym_id uuid NOT NULL REFERENCES gyms(id), name text NOT NULL, active boolean NOT NULL DEFAULT true, UNIQUE(gym_id,name));
CREATE TABLE expenses (id uuid PRIMARY KEY DEFAULT gen_random_uuid(), gym_id uuid NOT NULL REFERENCES gyms(id), branch_id uuid NOT NULL, category_id uuid REFERENCES expense_categories(id), vendor text, description text NOT NULL, amount numeric(12,2) NOT NULL CHECK(amount>0), currency char(3) NOT NULL DEFAULT 'INR', method text, incurred_on date NOT NULL, status text NOT NULL DEFAULT 'approved', receipt_key text, created_by uuid REFERENCES users(id), created_at timestamptz NOT NULL DEFAULT now(), FOREIGN KEY(gym_id,branch_id) REFERENCES branches(gym_id,id));
CREATE TABLE suppliers (id uuid PRIMARY KEY DEFAULT gen_random_uuid(), gym_id uuid NOT NULL REFERENCES gyms(id), name text NOT NULL, contact jsonb NOT NULL DEFAULT '{}', created_at timestamptz NOT NULL DEFAULT now());
CREATE TABLE products (id uuid PRIMARY KEY DEFAULT gen_random_uuid(), gym_id uuid NOT NULL REFERENCES gyms(id), sku text NOT NULL, name text NOT NULL, unit_price numeric(12,2) NOT NULL CHECK(unit_price>=0), quantity integer NOT NULL DEFAULT 0 CHECK(quantity>=0), reorder_level integer NOT NULL DEFAULT 0, expires_on date, active boolean NOT NULL DEFAULT true, UNIQUE(gym_id,sku));
CREATE TABLE inventory (id uuid PRIMARY KEY DEFAULT gen_random_uuid(), gym_id uuid NOT NULL REFERENCES gyms(id), branch_id uuid NOT NULL, product_id uuid NOT NULL REFERENCES products(id), delta integer NOT NULL CHECK(delta<>0), reason text NOT NULL, supplier_id uuid REFERENCES suppliers(id), reference text, created_by uuid REFERENCES users(id), created_at timestamptz NOT NULL DEFAULT now(), FOREIGN KEY(gym_id,branch_id) REFERENCES branches(gym_id,id));
CREATE TABLE equipment (id uuid PRIMARY KEY DEFAULT gen_random_uuid(), gym_id uuid NOT NULL REFERENCES gyms(id), branch_id uuid NOT NULL, name text NOT NULL, serial_number text, vendor_id uuid REFERENCES suppliers(id), purchased_on date, warranty_until date, condition text NOT NULL DEFAULT 'good', maintenance_log jsonb NOT NULL DEFAULT '[]', FOREIGN KEY(gym_id,branch_id) REFERENCES branches(gym_id,id));
CREATE TABLE notification_templates (id uuid PRIMARY KEY DEFAULT gen_random_uuid(), gym_id uuid REFERENCES gyms(id), key text NOT NULL, channel text NOT NULL, body text NOT NULL, approval_status text NOT NULL DEFAULT 'draft', UNIQUE(gym_id,key,channel));
CREATE TABLE automation_rules (id uuid PRIMARY KEY DEFAULT gen_random_uuid(), gym_id uuid NOT NULL REFERENCES gyms(id), name text NOT NULL, trigger_key text NOT NULL, conditions jsonb NOT NULL DEFAULT '{}', actions jsonb NOT NULL DEFAULT '[]', enabled boolean NOT NULL DEFAULT false, created_at timestamptz NOT NULL DEFAULT now());
CREATE TABLE automation_logs (id uuid PRIMARY KEY DEFAULT gen_random_uuid(), gym_id uuid NOT NULL REFERENCES gyms(id), rule_id uuid REFERENCES automation_rules(id), event_key text NOT NULL, status text NOT NULL, attempts integer NOT NULL DEFAULT 0, detail jsonb NOT NULL DEFAULT '{}', created_at timestamptz NOT NULL DEFAULT now());
CREATE TABLE member_documents (id uuid PRIMARY KEY DEFAULT gen_random_uuid(), gym_id uuid NOT NULL REFERENCES gyms(id), member_id uuid NOT NULL, file_key text NOT NULL, kind text NOT NULL, created_at timestamptz NOT NULL DEFAULT now(), FOREIGN KEY(gym_id,member_id) REFERENCES members(gym_id,id));
CREATE TABLE gym_settings (gym_id uuid PRIMARY KEY REFERENCES gyms(id), branding jsonb NOT NULL DEFAULT '{}', preferences jsonb NOT NULL DEFAULT '{}', integration_status jsonb NOT NULL DEFAULT '{}', updated_at timestamptz NOT NULL DEFAULT now());
CREATE TABLE gym_audit_events (LIKE audit_logs INCLUDING ALL);
CREATE TABLE member_users (gym_id uuid NOT NULL REFERENCES gyms(id), member_id uuid NOT NULL, user_id uuid NOT NULL REFERENCES users(id), created_at timestamptz NOT NULL DEFAULT now(), PRIMARY KEY(gym_id,member_id), UNIQUE(user_id), FOREIGN KEY(gym_id,member_id) REFERENCES members(gym_id,id));
CREATE TABLE member_communication_preferences (gym_id uuid NOT NULL REFERENCES gyms(id), member_id uuid NOT NULL, channel text NOT NULL, opted_in boolean NOT NULL DEFAULT false, consent_at timestamptz, revoked_at timestamptz, source text, PRIMARY KEY(gym_id,member_id,channel), FOREIGN KEY(gym_id,member_id) REFERENCES members(gym_id,id));
CREATE TABLE platform_settings (key text PRIMARY KEY, value jsonb NOT NULL, updated_by uuid REFERENCES users(id), updated_at timestamptz NOT NULL DEFAULT now());
CREATE TABLE platform_transactions (id uuid PRIMARY KEY DEFAULT gen_random_uuid(), gym_id uuid REFERENCES gyms(id), amount numeric(12,2) NOT NULL CHECK(amount>=0), currency char(3) NOT NULL DEFAULT 'INR', provider text NOT NULL, provider_reference text, status text NOT NULL, kind text NOT NULL, payload jsonb NOT NULL DEFAULT '{}', created_at timestamptz NOT NULL DEFAULT now());
CREATE TABLE payment_transactions (id uuid PRIMARY KEY DEFAULT gen_random_uuid(), gym_id uuid NOT NULL REFERENCES gyms(id), payment_id uuid NOT NULL REFERENCES payments(id), provider text NOT NULL, provider_reference text, status text NOT NULL, payload jsonb NOT NULL DEFAULT '{}', created_at timestamptz NOT NULL DEFAULT now());
CREATE TABLE attendance_device_events (id uuid PRIMARY KEY DEFAULT gen_random_uuid(), gym_id uuid NOT NULL REFERENCES gyms(id), device_id uuid NOT NULL REFERENCES attendance_devices(id), external_event_id text NOT NULL, member_number text, occurred_at timestamptz NOT NULL, outcome text NOT NULL, detail jsonb NOT NULL DEFAULT '{}', created_at timestamptz NOT NULL DEFAULT now(), UNIQUE(device_id,external_event_id));
CREATE TABLE payment_webhook_events (provider text NOT NULL, event_id text NOT NULL, received_at timestamptz NOT NULL DEFAULT now(), processed_at timestamptz, status text NOT NULL, detail jsonb NOT NULL DEFAULT '{}', PRIMARY KEY(provider,event_id));
CREATE TABLE payment_intents (id uuid PRIMARY KEY DEFAULT gen_random_uuid(), gym_id uuid NOT NULL REFERENCES gyms(id), member_id uuid NOT NULL, membership_id uuid, installment_id uuid REFERENCES emi_installments(id), provider text NOT NULL, provider_order_id text NOT NULL UNIQUE, amount numeric(12,2) NOT NULL CHECK(amount>0), status text NOT NULL DEFAULT 'created', payload jsonb NOT NULL DEFAULT '{}', created_at timestamptz NOT NULL DEFAULT now(), FOREIGN KEY(gym_id,member_id) REFERENCES members(gym_id,id), FOREIGN KEY(gym_id,membership_id) REFERENCES memberships(gym_id,id));

-- Starter role defaults; owners can customize these grants in the role editor.
INSERT INTO permissions(key,description) VALUES
 ('members.get','View member records'),('members.post','Register members'),('members.patch','Update members'),('members.delete','Archive members'),
 ('memberships.get','View plans and member agreements'),('memberships.post','Create plans and memberships'),('memberships.patch','Update plans and memberships'),('memberships.delete','Archive plans'),
 ('payments.get','View payment ledger'),('payments.post','Record a member payment'),('attendance.get','View attendance'),('attendance.post','Check members in'),
 ('training.get','View training records'),('training.post','Manage training records'),('training.patch','Update training records'),('classes.get','View classes'),('classes.post','Manage classes'),
 ('staff.get','View staff'),('staff.post','Manage staff'),('staff.patch','Update staff'),('payroll.get','View payroll'),('payroll.post','Manage payroll'),
 ('leads.get','View leads'),('leads.post','Manage leads'),('expenses.get','View expenses'),('expenses.post','Manage expenses'),('expenses.patch','Edit expenses'),('inventory.get','View inventory'),('inventory.post','Manage inventory'),('inventory.patch','Edit inventory'),
 ('support.get','View support tickets'),('support.post','Manage support tickets'),('notifications.get','View notification log'),('notifications.post','Send notifications'),('automations.get','View automations'),('automations.post','Manage automations'),('branches.get','View branches'),('branches.post','Manage branches'),('settings.get','View gym settings'),('settings.patch','Edit gym settings'),('subscriptions.get','View SaaS subscription'),('reports.get','View gym reports'),('classes.patch','Update class schedules') ON CONFLICT DO NOTHING;

-- Atomic membership payment ledger operation. Gateway callbacks must be verified before calling.
CREATE OR REPLACE FUNCTION record_member_payment(p_gym_id uuid, p_member_id uuid, p_membership_id uuid, p_amount numeric, p_method text, p_status text DEFAULT 'paid', p_provider text DEFAULT 'manual', p_reference text DEFAULT NULL, p_installment_id uuid DEFAULT NULL, p_idempotency_key text DEFAULT NULL)
RETURNS payments LANGUAGE plpgsql SECURITY DEFINER SET search_path = public AS $$
DECLARE v_payment payments; v_invoice_no text; v_membership_total numeric; v_paid numeric; v_installment emi_installments;
BEGIN
 IF p_amount <= 0 OR p_status NOT IN ('paid','pending','failed','refunded') THEN RAISE EXCEPTION 'Invalid amount or payment status'; END IF;
 IF NOT EXISTS(SELECT 1 FROM members WHERE id=p_member_id AND gym_id=p_gym_id AND deleted_at IS NULL) THEN RAISE EXCEPTION 'Member not found in tenant'; END IF;
 IF p_idempotency_key IS NOT NULL AND EXISTS(SELECT 1 FROM payments WHERE gym_id=p_gym_id AND idempotency_key=p_idempotency_key) THEN SELECT * INTO v_payment FROM payments WHERE gym_id=p_gym_id AND idempotency_key=p_idempotency_key; IF v_payment.member_id<>p_member_id OR v_payment.amount<>p_amount OR v_payment.membership_id IS DISTINCT FROM p_membership_id THEN RAISE EXCEPTION 'Idempotency key was reused with different payment data'; END IF; RETURN v_payment; END IF;
 IF p_membership_id IS NOT NULL THEN
   SELECT total INTO v_membership_total FROM memberships WHERE id=p_membership_id AND gym_id=p_gym_id AND member_id=p_member_id FOR UPDATE;
   IF NOT FOUND THEN RAISE EXCEPTION 'Membership does not belong to member'; END IF;
   IF p_idempotency_key IS NOT NULL AND EXISTS(SELECT 1 FROM payments WHERE gym_id=p_gym_id AND idempotency_key=p_idempotency_key) THEN SELECT * INTO v_payment FROM payments WHERE gym_id=p_gym_id AND idempotency_key=p_idempotency_key; IF v_payment.member_id<>p_member_id OR v_payment.amount<>p_amount OR v_payment.membership_id IS DISTINCT FROM p_membership_id THEN RAISE EXCEPTION 'Idempotency key was reused with different payment data'; END IF; RETURN v_payment; END IF;
   SELECT COALESCE(sum(amount),0) INTO v_paid FROM payments WHERE gym_id=p_gym_id AND membership_id=p_membership_id AND status='paid';
   IF p_status='paid' AND p_amount>v_membership_total-v_paid THEN RAISE EXCEPTION 'Payment exceeds outstanding membership balance'; END IF;
 END IF;
 IF p_installment_id IS NOT NULL THEN
   SELECT i.* INTO v_installment FROM emi_installments i JOIN emi_schedules s ON s.id=i.schedule_id AND s.gym_id=i.gym_id WHERE i.id=p_installment_id AND i.gym_id=p_gym_id AND (p_membership_id IS NULL OR s.membership_id=p_membership_id) FOR UPDATE OF i;
   IF NOT FOUND OR p_amount>v_installment.amount-v_installment.amount_paid THEN RAISE EXCEPTION 'Installment is unavailable or amount exceeds its balance'; END IF;
 END IF;
 INSERT INTO payments(gym_id,member_id,membership_id,amount,method,status,idempotency_key,external_reference,paid_at)
 VALUES(p_gym_id,p_member_id,p_membership_id,p_amount,p_method,p_status,p_idempotency_key,p_reference,CASE WHEN p_status='paid' THEN now() END)
 ON CONFLICT(gym_id,idempotency_key) DO NOTHING RETURNING * INTO v_payment;
 IF NOT FOUND AND p_idempotency_key IS NOT NULL THEN SELECT * INTO v_payment FROM payments WHERE gym_id=p_gym_id AND idempotency_key=p_idempotency_key; RETURN v_payment; END IF;
 IF p_status='paid' AND p_installment_id IS NOT NULL THEN
   UPDATE emi_installments SET amount_paid=LEAST(amount,amount_paid+p_amount), status=CASE WHEN amount_paid+p_amount>=amount THEN 'paid' WHEN amount_paid+p_amount>0 THEN 'partially_paid' ELSE status END WHERE id=p_installment_id AND gym_id=p_gym_id;
   IF NOT FOUND THEN RAISE EXCEPTION 'Installment not found in tenant'; END IF;
 END IF;
 IF p_status='paid' THEN
   v_invoice_no := 'INV-' || to_char(now(),'YYYYMM') || '-' || upper(substr(replace(gen_random_uuid()::text,'-',''),1,8));
   INSERT INTO invoices(gym_id,member_id,invoice_number,amounts) VALUES(p_gym_id,p_member_id,v_invoice_no,jsonb_build_object('total',p_amount,'paid',p_amount,'balance',0,'payment_id',v_payment.id));
 END IF;
 IF p_provider <> 'manual' THEN INSERT INTO payment_transactions(gym_id,payment_id,provider,provider_reference,status) VALUES(p_gym_id,v_payment.id,p_provider,p_reference,p_status); END IF;
 RETURN v_payment;
END; $$;
REVOKE ALL ON FUNCTION record_member_payment(uuid,uuid,uuid,numeric,text,text,text,text,uuid,text) FROM PUBLIC;
CREATE OR REPLACE FUNCTION create_emi_schedule(p_gym_id uuid,p_membership_id uuid,p_advance numeric,p_installment numeric,p_count integer,p_first_due date,p_frequency_days integer DEFAULT 30,p_advance_method text DEFAULT 'cash')
RETURNS emi_schedules LANGUAGE plpgsql SECURITY DEFINER SET search_path = public AS $$
DECLARE v_schedule emi_schedules; v_total numeric; v_due numeric;
BEGIN
 SELECT total INTO v_total FROM memberships WHERE id=p_membership_id AND gym_id=p_gym_id FOR UPDATE;
 IF NOT FOUND OR p_count<1 OR p_count>60 OR p_installment<=0 OR p_advance<0 OR p_frequency_days<1 OR p_advance_method NOT IN ('cash','upi','card','bank_transfer','cheque','other') THEN RAISE EXCEPTION 'Invalid installment schedule'; END IF;
 IF p_advance + p_installment*p_count < v_total OR p_advance >= v_total THEN RAISE EXCEPTION 'Installment amounts must cover the balance, and advance must be less than total'; END IF;
 INSERT INTO emi_schedules(gym_id,membership_id,frequency) VALUES(p_gym_id,p_membership_id,p_frequency_days::text || ' days') RETURNING * INTO v_schedule;
 IF p_advance>0 THEN
   INSERT INTO payments(gym_id,member_id,membership_id,amount,method,status,paid_at,idempotency_key) SELECT p_gym_id,member_id,p_membership_id,p_advance,p_advance_method,'paid',now(),'emi-advance:'||v_schedule.id FROM memberships WHERE id=p_membership_id AND gym_id=p_gym_id;
   INSERT INTO invoices(gym_id,member_id,invoice_number,amounts) SELECT p_gym_id,member_id,'INV-'||to_char(now(),'YYYYMM')||'-'||upper(substr(replace(gen_random_uuid()::text,'-',''),1,8)),jsonb_build_object('total',p_advance,'paid',p_advance,'balance',0,'emi_schedule_id',v_schedule.id) FROM memberships WHERE id=p_membership_id AND gym_id=p_gym_id;
 END IF;
 v_due := v_total - p_advance;
 FOR i IN 1..p_count LOOP
   INSERT INTO emi_installments(gym_id,schedule_id,installment_no,due_on,amount,status)
   VALUES(p_gym_id,v_schedule.id,i,p_first_due + ((i-1)*p_frequency_days),LEAST(p_installment,v_due),'pending');
   v_due := v_due - LEAST(p_installment,v_due);
   EXIT WHEN v_due<=0;
 END LOOP;
 RETURN v_schedule;
END; $$;
REVOKE ALL ON FUNCTION create_emi_schedule(uuid,uuid,numeric,numeric,integer,date,integer,text) FROM PUBLIC;
CREATE OR REPLACE FUNCTION provision_gym_from_application(p_application_id uuid,p_owner_user_id uuid,p_reviewer_id uuid)
RETURNS gyms LANGUAGE plpgsql SECURITY DEFINER SET search_path = public AS $$
DECLARE a gym_applications; g gyms; b branches; owner_role roles; branch_count integer; base_slug text;
BEGIN
 SELECT * INTO a FROM gym_applications WHERE id=p_application_id AND status IN ('submitted','under_review') FOR UPDATE;
 IF NOT FOUND THEN RAISE EXCEPTION 'Application unavailable or already reviewed'; END IF;
 branch_count := GREATEST(1,LEAST(100,COALESCE((a.payload->>'numberOfBranches')::integer,1)));
 base_slug := trim(both '-' from regexp_replace(lower(a.gym_name),'[^a-z0-9]+','-','g')) || '-' || substr(replace(gen_random_uuid()::text,'-',''),1,6);
 INSERT INTO gyms(name,slug,status,owner_name,email,phone,whatsapp,address,gst_number,category,approved_at)
 VALUES(a.gym_name,base_slug,'active',a.owner_name,a.email,a.phone,a.payload->>'whatsapp',COALESCE(a.payload->'address','{}'),a.payload->>'gstNumber',a.payload->>'category',now()) RETURNING * INTO g;
 FOR i IN 1..branch_count LOOP
  INSERT INTO branches(gym_id,name,code,address) VALUES(g.id,CASE WHEN i=1 THEN COALESCE(a.payload->>'branchName','Main Branch') ELSE 'Branch '||i END,'BR-'||lpad(i::text,3,'0'),COALESCE(a.payload->'address','{}')) RETURNING * INTO b;
 END LOOP;
 INSERT INTO users(id,email,full_name) VALUES(p_owner_user_id,a.email,a.owner_name) ON CONFLICT(id) DO UPDATE SET email=EXCLUDED.email,full_name=EXCLUDED.full_name;
 SELECT * INTO b FROM branches WHERE gym_id=g.id ORDER BY code LIMIT 1;
 INSERT INTO gym_users(gym_id,user_id,branch_id,status) VALUES(g.id,p_owner_user_id,b.id,'active');
 INSERT INTO roles(gym_id,name,is_system) VALUES(g.id,'Owner',true) RETURNING * INTO owner_role;
 INSERT INTO user_roles(gym_id,user_id,role_id) VALUES(g.id,p_owner_user_id,owner_role.id);
 INSERT INTO roles(gym_id,name,is_system) VALUES(g.id,'Receptionist',true),(g.id,'Trainer',true),(g.id,'Accountant',true),(g.id,'Branch Manager',true),(g.id,'Sales Executive',true);
 INSERT INTO role_permissions(role_id,permission_key) SELECT r.id,p.key FROM roles r CROSS JOIN permissions p WHERE r.gym_id=g.id AND r.name='Receptionist' AND p.key IN ('members.get','members.post','members.patch','memberships.get','memberships.post','payments.get','payments.post','attendance.get','attendance.post');
 INSERT INTO role_permissions(role_id,permission_key) SELECT r.id,p.key FROM roles r CROSS JOIN permissions p WHERE r.gym_id=g.id AND r.name='Trainer' AND p.key IN ('members.get','attendance.get','training.get','training.post','training.patch','classes.get');
 INSERT INTO role_permissions(role_id,permission_key) SELECT r.id,p.key FROM roles r CROSS JOIN permissions p WHERE r.gym_id=g.id AND r.name='Accountant' AND p.key IN ('members.get','memberships.get','payments.get','payments.post','expenses.get','expenses.post','expenses.patch','payroll.get','payroll.post','reports.get');
 INSERT INTO role_permissions(role_id,permission_key) SELECT r.id,p.key FROM roles r CROSS JOIN permissions p WHERE r.gym_id=g.id AND r.name='Branch Manager' AND p.key NOT IN ('settings.patch','subscriptions.get');
 INSERT INTO role_permissions(role_id,permission_key) SELECT r.id,p.key FROM roles r CROSS JOIN permissions p WHERE r.gym_id=g.id AND r.name='Sales Executive' AND p.key IN ('members.get','memberships.get','memberships.post','leads.get','leads.post');
 INSERT INTO gym_settings(gym_id,branding,preferences) VALUES(g.id,jsonb_build_object('name',g.name),jsonb_build_object('currency','INR'));
 UPDATE gym_applications SET status='approved',reviewed_by=p_reviewer_id,reviewed_at=now() WHERE id=a.id;
 INSERT INTO audit_logs(gym_id,actor_id,action,entity_type,entity_id,metadata) VALUES(g.id,p_reviewer_id,'gym.provisioned','gym',g.id,jsonb_build_object('application_id',a.id));
 RETURN g;
END; $$;
REVOKE ALL ON FUNCTION provision_gym_from_application(uuid,uuid,uuid) FROM PUBLIC;
CREATE OR REPLACE FUNCTION book_class(p_gym_id uuid,p_class_id uuid,p_member_id uuid,p_session_at timestamptz)
RETURNS class_bookings LANGUAGE plpgsql SECURITY DEFINER SET search_path = public AS $$
DECLARE v_class classes; v_count integer; v_booking class_bookings;
BEGIN
 SELECT * INTO v_class FROM classes WHERE id=p_class_id AND gym_id=p_gym_id AND active FOR UPDATE;
 IF NOT FOUND THEN RAISE EXCEPTION 'Class unavailable'; END IF;
 SELECT count(*) INTO v_count FROM class_bookings WHERE gym_id=p_gym_id AND class_id=p_class_id AND session_at=p_session_at AND status='booked';
 IF v_count>=v_class.capacity THEN RAISE EXCEPTION 'Class is full'; END IF;
 INSERT INTO class_bookings(gym_id,class_id,member_id,session_at,status) VALUES(p_gym_id,p_class_id,p_member_id,p_session_at,'booked') RETURNING * INTO v_booking;
 RETURN v_booking;
END; $$;
REVOKE ALL ON FUNCTION book_class(uuid,uuid,uuid,timestamptz) FROM PUBLIC;

-- Standalone PostgreSQL access is mediated by the GymOS server using Prisma.
-- Tenant authorization is derived from persisted sessions and checked by server helpers.

