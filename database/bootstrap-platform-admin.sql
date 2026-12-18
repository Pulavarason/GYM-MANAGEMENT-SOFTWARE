-- Create the first platform admin only after registering that account through GymOS.
-- Run from a trusted local PostgreSQL administrator session. Replace the email.
INSERT INTO platform_admins(user_id, role)
SELECT id, 'super_admin'
FROM users
WHERE email = 'platform-admin@example.test'
ON CONFLICT (user_id) DO NOTHING;
