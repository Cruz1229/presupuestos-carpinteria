# Migraciones Fase 02

**Estado:** generación pendiente. No hay SQL ni snapshots generados por Drizzle Kit en este commit. El modelo TypeScript y el SQL de seguridad están versionados en el repositorio.

Ejecutar desde la raíz `pnpm db:generate:initial` únicamente en una copia limpia sin migraciones. Este comando genera 0000_identity_base y sus metadatos con Drizzle Kit, después 0001_identity_security como migración personalizada y copia el SQL revisado de bootstrap. Revisar SQL, snapshots y journal; confirmar los archivos en Git antes de migrar. El script rechaza regenerar una línea base existente; si se interrumpe, revisar los archivos parciales sin borrar una migración aplicada. No usar push. La FK diferida de titular, los triggers y las políticas son SQL personalizado, no están representados en los snapshots: revisar que futuros diffs no los eliminen.

Los comandos status/migrate verifican orden y SHA-256 de las migraciones aplicadas y usan un bloqueo asesor en la conexión migradora. Nunca editar una migración aplicada; crear otra. Mantener LF.


## Incremento 04.2 (candidato)

La línea base original se genera con drizzle.baseline.config.ts. Después, con los dos primeros registros del journal intactos, ejecutar `pnpm db:generate:auth` para producir 0002_auth_persistence y 0003_auth_security. Si la línea base ya existe, omitir db:generate:initial. No editar snapshots ni regenerar migraciones aplicadas; detener ante cualquier historia distinta o generación parcial. Revisar y versionar SQL y meta antes de `pnpm db:check`, `pnpm db:migrate` y `pnpm db:status`, exclusivamente en la BD sintética local autorizada. Generación, aplicación y pruebas reales todavía pendientes.

## Incremento 04.3c (candidato)

Tras revisar y versionar la pareja 0002/0003, ejecutar `pnpm db:generate:mfa` para generar 0004_mfa_login_context y 0005_mfa_login_security. No regenerar 04.2: `drizzle.auth.config.ts` conserva su entrada previa. Revisar SQL, journal, snapshots y permisos antes de aplicar. No hay generación ni aplicación acreditadas. No usar `db:generate` genérico para saltarse la pareja de seguridad.

## Incremento 04.3d (candidato)

Después de revisar y versionar 0004/0005, `pnpm db:generate:session` prepara 0006_mfa_session_transactions, migración personalizada con tabla de auditoría global y funciones internas. No ejecutar el SQL directamente ni habilitar acceso runtime. Revisar SQL y journal antes de aplicar. Pendiente de prueba real.
