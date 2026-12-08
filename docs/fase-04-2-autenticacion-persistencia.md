# Fase 04.2 — Autenticación y persistencia de identidad

Estado: incremento parcial candidato, no autenticación funcional ni aceptación. Base: fase-04-identidad-acceso (04.1). Referencias C16 §6–9, C15, C23, C30, C38 y las instrucciones de desarrollo local Windows 11. Rama separada para revisión; no cambios a main, no despliegue ni datos reales.

## Incorporado

- Esquema Drizzle de credenciales, tokens por propósito y versión de seguridad, factores TOTP cifrados y códigos de recuperación ligados al factor de la misma cuenta.
- SQL personalizado para RLS forzado, mantenimiento por migrador, sin permisos de tablas ni funciones para presupuestos_app. Operaciones internas de alta pendiente, confirmación de correo, emisión de reset (30 minutos), confirmación de reset con revocación de sesiones/desafíos e incremento de versión sin eliminar MFA, y avance monotónico del intervalo TOTP. El avance presupone verificación anterior por biblioteca; NO es un verificador TOTP ni una operación autorizada para runtime.
- Generador de migraciones separado de la línea base original. Ver database/migrations/README.md. Las migraciones generadas y sus snapshots aún no están versionados; no aplicar SQL de bootstrap directamente.
- PasswordHasher: puerto de biblioteca node-argon2 candidata (MIT según su README oficial, https://github.com/ranisalt/node-argon2). Parámetros iniciales C16: 19456 KiB, 2 iteraciones, p=1, salt aleatorio de 16 bytes y resultado de 32 bytes. Valida formato autocontenido y acota concurrencia. No hay dependencia instalada, implementación real del puerto ni calibración; no utilizar un sustituto de prueba como proveedor.
- AES-256-GCM por crypto de Node, AAD ligada a cuenta/factor/versión, nonce aleatorio de 96 bits, clave externa de 256 bits sin valor predeterminado. Generación de diez códigos de recuperación de 128 bits y digest por dominio. Falta custodia/rotación de clave y consumo transaccional de códigos.

## Pruebas observadas

2026-12-08: copia aislada de password-hasher.ts (f11680b4e8e6909e2966e4596ef14a1eb90c82f7), mfa-secrets.ts (0817744dbe89442954b312c9bae3c154f992fd0c), session-policy.ts (99ec547617610166372379893ff2ba11a4df6495) y auth-persistence.unit.cjs (5a3a907a4c770097fb4b1c27c81219f34a2240a1), SHA Git comprobados contra la rama. TypeScript 5.8.3 estricto ES2022/CommonJS, Node 22.16.0: 4 pruebas aprobadas, 0 fallidas. La prueba de Argon2id usa doble sintético: comprueba contrato, no algoritmo. AES-GCM y generación aleatoria usan crypto real de Node. No equivale al build completo, integración SQL, prueba criptográfica Argon2id, PC02/10 o aceptación Windows.

## Pendiente / bloqueo

No se pudo instalar dependencias ni generar migraciones Drizzle en el entorno disponible (sin pnpm, PostgreSQL ni resolución DNS del registro npm). La escritura adicional de funciones de inicio de sesión/desafío fue bloqueada por los controles de la herramienta. No se introdujeron rutas ni permisos alternativos.

Antes de habilitar autenticación: aprobar y fijar bibliotecas, lockfile, perfil medido y lista local de contraseñas comprometidas; generar y revisar migraciones, ejecutar pruebas reales con roles sintéticos; completar repositorio/servicio NestJS con operaciones mínimas, correo local simulado, pruebas de posesión de correo y límites antiabuso, alta y consumo de desafíos MFA, TOTP real, recuperación de factor, sesión opaca y política por rol, cookies y CSRF, auditoría y pruebas negativas/concurrentes. La alta duplicada no debe modificar credenciales. El reset no debe autenticar ni desactivar MFA. No exponer la confirmación de correo sin verificar propósito, cuenta y prueba requerida. No otorgar EXECUTE hasta completar controles y revisar el diseño de permisos y auditoría; no usar el migrador como identidad runtime.

Comandos para revisión y validación posterior (solo base sintética local autorizada):
- pnpm db:generate:initial (solo si no existe línea base)
- pnpm db:generate:auth
- pnpm db:check
- Revisar y versionar SQL y meta antes de pnpm db:migrate y pnpm db:status.
- pnpm --filter @presupuestos/backend test:identity
- pnpm test:backend y pnpm db:test

Siguiente actividad: terminar 04.2 y validar flujo completo con PostgreSQL real antes de avanzar a invitaciones, membresías y permisos. Riesgo alto, revisión humana y aceptación pendientes.
