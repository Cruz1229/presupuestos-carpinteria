-- Catalog only. No accounts, passwords or grants to runtime.
INSERT INTO tenancy.permission(code,description) VALUES
('negocio.consultar','Consultar negocio'),
('negocio.configurar','Configurar negocio'),
('negocio.transferir','Transferir titularidad'),
('negocio.cierre_solicitar','Solicitar cierre'),
('membresias.listar','Consultar membresías'),
('membresias.invitar','Invitar miembros'),
('membresias.revocar','Revocar membresía'),
('copropietarios.gestionar','Gestionar copropietarios'),
('roles.consultar','Consultar roles'),
('roles.definir','Definir roles'),
('roles.delegar','Delegar permisos'),
('asignaciones.gestionar','Gestionar asignaciones')
ON CONFLICT (code) DO NOTHING;
INSERT INTO tenancy.role_template(code,name) VALUES
('owner','Titular'),('coowner','Copropietario'),('admin','Administrador'),
('estimator','Presupuestista'),('designer','Diseñador'),('operator','Operador'),('seller','Vendedor')
ON CONFLICT (code) DO NOTHING;
