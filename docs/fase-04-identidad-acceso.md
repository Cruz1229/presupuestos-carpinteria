# Fase 04 — Identidad y acceso (incremento 04.1)

Base: fase-03-fundamentos-backend. Referencias: C16 v0.64, C17 v0.65, C15, C23 y C12; instrucciones locales Windows 11. No se habilitan rutas HTTP ni accesos privados nuevos. Este incremento no es aceptación de fase ni acta A1.

## Código

- src/identity/permission-policy.ts: evaluador interno de reglas de rol e individuales ya resueltas, acción, tenant, alcance, campos, caducidad y revocación. Denegación prevalente y ausencia de concesión = rechazo. Solo alcances presentes en esquema fase 02. No existe bypass por ser superadministrador. La máscara vacía de concesión solo admite acción sin campos; la máscara vacía de denegación bloquea la acción. Convención conservadora pendiente de validar contra matriz definitiva.
- src/identity/session-policy.ts: emisión de 32 bytes aleatorios, digest SHA-256 separado por propósito, normalización NFC y límites preliminares de contraseña; NO es hash de contraseña. Comprueba instantáneas de sesión (clase, cuenta verificada, seguridad, revocación, inactividad, expiración absoluta y MFA requerido).
- test/identity.unit.cjs: casos sintéticos positivos y negativos. Ejecutar desde raíz con pnpm --filter @presupuestos/backend test:identity; test completo con pnpm --filter @presupuestos/backend test.

## Límites y siguientes incrementos

No utilizar estas funciones como única autorización. El consumidor futuro debe obtener sesión, membresía, roles, reglas, propiedad y asignaciones de BD con contexto confiable, exigir restricciones de estado/suscripción y cuota, revalidar dentro de la transacción y auditar. No confiar en el body ni convertir resultado de permisos en RLS. La separación de clase no crea autenticación de plataforma. No hay correo, cookies, endpoints, claves reales ni cambios a permisos SQL.

1. Generar y revisar migraciones iniciales de fase 02 desde su esquema actual; confirmar hashes y journal, rol runtime sin BYPASSRLS, y db:test con dos tenants sintéticos en Windows. No regenerar sobre una historia aplicada.
2. Migración posterior versionada: credenciales Argon2id (biblioteca y parámetros tras evaluación), factores, desafíos, tokens, revocación y funciones mínimas sin acceso directo a secretos. No ampliar permisos del rol app globalmente.
3. Alta y verificación, MFA, login, cookies y CSRF, recuperación, límites y revocación concurrente; correo simulado local sin enviar datos a terceros.
4. Alta de negocio y titular único, aceptación atómica de invitación (72 h), reset (30 min), permisos y delegación sin autoescalamiento. Validar matriz de campos y alcances antes de habilitar.
5. Superadministración separada y concesiones JIT (máx. 24 h) / emergencia (máx. 1 h) con MFA, causa, ámbito y auditoría transaccional; no acceso privado por rol global.
6. Pruebas de integración y PC02/10, concurrencia, revocación, aislamiento real y negativos C16/C17. No afirmar fase 04 completa hasta disponer de resultados.

No se agregan dependencias ni cambios destructivos. Parámetros de sesión se reciben por política de servidor, sin valores definitivos fijados. Los módulos de fase 02/03 permanecen intactos. No se verifica el entorno Windows desde este chat.

## Evidencia de prueba aislada

2026-12-08: copias de los dos módulos y test con SHA Git idénticos a los blobs de la rama (f9686f8b472a16342ba1cb4a72f974380d7aebc6, 99ec547617610166372379893ff2ba11a4df6495, 34f2c5e8eb05353fc64fbbd0bc1b0e7812f3bd43). Compilación estricta aislada TypeScript 5.8.3, target ES2022 y CommonJS; Node 22.16.0, node --test: 6 pruebas aprobadas, 0 fallidas. No es el build completo NestJS ni PC02/10 ni prueba de Windows/PostgreSQL. No se acredita aceptación de fase.
