# Migraciones Fase 02

**Estado:** generación pendiente. No hay SQL ni snapshots generados por Drizzle Kit en este commit. El modelo TypeScript y el SQL de seguridad están versionados en el repositorio.

Ejecutar desde la raíz `pnpm db:generate:initial` únicamente en una copia limpia sin migraciones. Este comando genera 0000_identity_base y sus metadatos con Drizzle Kit, después 0001_identity_security como migración personalizada y copia el SQL revisado de bootstrap. Revisar SQL, snapshots y journal; confirmar los archivos en Git antes de migrar. El script rechaza regenerar una línea base existente; si se interrumpe, revisar los archivos parciales sin borrar una migración aplicada. No usar push. La FK diferida de titular, los triggers y las políticas son SQL personalizado, no están representados en los snapshots: revisar que futuros diffs no los eliminen.

Los comandos status/migrate verifican orden y SHA-256 de las migraciones aplicadas y usan un bloqueo asesor en la conexión migradora. Nunca editar una migración aplicada; crear otra. Mantener LF.

