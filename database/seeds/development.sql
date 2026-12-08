-- Synthetic fixtures only; no login credentials or usable sessions.
INSERT INTO iam."user"(id,name,email,email_verified_at,state) VALUES
('10000000-0000-4000-8000-000000000001','Usuario ficticio A','fixture-a@example.invalid',now(),'active'),
('10000000-0000-4000-8000-000000000002','Usuario ficticio B','fixture-b@example.invalid',now(),'active');
INSERT INTO tenancy.tenant(tenant_id,name) VALUES
('20000000-0000-4000-8000-000000000001','Taller ficticio A'),
('20000000-0000-4000-8000-000000000002','Taller ficticio B');
INSERT INTO tenancy.membership(tenant_id,id,user_id) VALUES
('20000000-0000-4000-8000-000000000001','30000000-0000-4000-8000-000000000001','10000000-0000-4000-8000-000000000001'),
('20000000-0000-4000-8000-000000000002','30000000-0000-4000-8000-000000000002','10000000-0000-4000-8000-000000000002');
UPDATE tenancy.tenant t SET owner_membership_id=m.id,state='active'
FROM tenancy.membership m WHERE t.tenant_id=m.tenant_id AND t.tenant_id IN
('20000000-0000-4000-8000-000000000001','20000000-0000-4000-8000-000000000002');
INSERT INTO tenancy.settings(tenant_id) VALUES
('20000000-0000-4000-8000-000000000001'),('20000000-0000-4000-8000-000000000002');
INSERT INTO tenancy.role(tenant_id,id,name,template_code) VALUES
('20000000-0000-4000-8000-000000000001','40000000-0000-4000-8000-000000000001','Titular','owner'),
('20000000-0000-4000-8000-000000000002','40000000-0000-4000-8000-000000000002','Titular','owner');
INSERT INTO tenancy.membership_role(tenant_id,membership_id,role_id) VALUES
('20000000-0000-4000-8000-000000000001','30000000-0000-4000-8000-000000000001','40000000-0000-4000-8000-000000000001'),
('20000000-0000-4000-8000-000000000002','30000000-0000-4000-8000-000000000002','40000000-0000-4000-8000-000000000002');
INSERT INTO tenancy.permission_rule(tenant_id,role_id,action_code,effect,scope)
SELECT tenant_id,id,'negocio.consultar','allow','all' FROM tenancy.role WHERE id IN
('40000000-0000-4000-8000-000000000001','40000000-0000-4000-8000-000000000002');
