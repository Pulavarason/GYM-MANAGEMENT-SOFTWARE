ALTER TABLE leads ADD COLUMN converted_member_id uuid;
ALTER TABLE leads
  ADD CONSTRAINT leads_converted_member_tenant_fk
  FOREIGN KEY (gym_id, converted_member_id) REFERENCES members(gym_id, id);
