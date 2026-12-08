# Fase 03 — Fundamentos del backend (candidato)

Base: fase-02-modelo-datos, 33bf9c0. No integración a main, no nuevas dependencias ni cambios de permisos, tablas o migraciones. Desarrollo local únicamente. Referencias: C25 RC25-01–09/16–26/55–56, C29 RC29-09/10, C15/C17/C23.

- Módulos explícitos por DI: config, database, health, audit. El rol de aplicación y la base local son obligatorios. No cargar .env.migration en el runtime.
- Mantener GET /health y /health/db para los scripts y frontend existentes. Futuras rutas de negocio bajo /api/v1, snake_case, recursos plurales, respuestas explícitas data/meta. Sin nuevas rutas de negocio ni proxy genérico.
- DTO cerrado mediante StrictObjectPipe por operación: declarar los parsers de todos los campos, incluidos los filtros permitidos; no aceptar actor/tenant/rol libre como autoridad. Sin coerción implícita ni asignación masiva. Cada módulo debe validar semántica, escala decimal y permisos propios. No hay validación universal de DTO sin esquema.
- Errores HTTP application/problem+json con código C25, título genérico y UUID de correlación generado por servidor. No serializar excepciones originales. Los códigos específicos de dominio y diagnósticos de campo autorizados se incorporarán por operación. Logs mínimos en stdout, no auditoría formal ni persistencia de denegaciones.
- withTenant abre una única TX, establece GUC locales parametrizadas, verifica membresía y entrega contexto a callback interno. Actor solo desde autenticación verificada (Fase 04); RLS no sustituye permisos por acción. Sin reintentos automáticos ni transacciones externas.
- AuditService prepara e intenta insertar éxito con la misma TX; metadata vacía y sin texto libre. El rol actual no tiene INSERT de auditoría; el escritor autorizado y catálogo de acciones quedan pendientes para Fase 04. El error se propaga y bloquea commit si el servicio es esperado dentro del callback. No habilitar permisos generales ni usar rol migrador. Falta canal durable para denegaciones/fallos; stdout no lo sustituye.
- Paginación local candidata: 50 por defecto, máximo 100; validar en PC09. Cursor cifrado/autenticado AES-GCM, ligado a tenant, actor, audiencia, recurso, digest canónico de filtros, orden y versión. Clave de 32 bytes y TTL se proveerán mediante configuración segura cuando exista una ruta autorizada; no hay clave por defecto. Reautorizar siempre, no usar cursor como permiso; consulta debe aplicar filtros permitidos y orden total con ID de desempate, limit+1 y predicado keyset. No promete snapshot. No hay endpoint de listado todavía.
- Contrato OpenAPI completo, CSRF, autenticación, idempotencia persistente, límites de carga y auditoría de plataforma se completan junto a operaciones concretas. No se declaran implementados.

## Verificación local

Desde raíz, tras instalar dependencias revisadas y generar/versionar lockfile:

```powershell
pnpm check
pnpm test:backend
pnpm db:test
```

La última prueba requiere migraciones Fase 02 revisadas y aplicadas en base sintética local; no correr sobre datos reales. La prueba HTTP usa Nest real y BD simulada, no prueba RLS ni transacciones reales. Agregar pruebas de rollback, membresía y limpieza de contexto bajo rol runtime y escritura auditada cuando esté habilitada. Ninguna suite de esta fase fue ejecutada en Windows/PostgreSQL en esta entrega. Revisión humana y ejecución pendientes antes de integración.
