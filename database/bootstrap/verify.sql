-- Ejecutar en pgAdmin, conectado a presupuestos_local como presupuestos_app.
SELECT current_database() AS base_de_datos, current_user AS usuario, 1 AS conexion;
SELECT rolname, rolsuper, rolcreatedb, rolcreaterole, rolreplication, rolbypassrls
FROM pg_roles
WHERE rolname = current_user;
