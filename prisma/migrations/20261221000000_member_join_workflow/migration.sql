ALTER TABLE members
  ADD COLUMN is_student boolean NOT NULL DEFAULT false,
  ADD COLUMN student_id_verified boolean NOT NULL DEFAULT false;

ALTER TABLE memberships
  ADD COLUMN discount_amount numeric(12,2) NOT NULL DEFAULT 0 CHECK (discount_amount >= 0),
  ADD COLUMN discount_reason text,
  ADD COLUMN add_ons jsonb NOT NULL DEFAULT '[]'::jsonb;
