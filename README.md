# Presupuestos Carpintería

Base de desarrollo local para Windows 11: Next.js, NestJS, PostgreSQL y Drizzle ORM. Sin Docker, nube ni despliegue.

## Preparar el sistema

Requisitos: Node.js 24 LTS recomendado, pnpm 10 recomendado, Git y PostgreSQL local en 127.0.0.1:5432. PostgreSQL debe estar iniciado. Ejecuta desde la raíz del repositorio en PowerShell:

```powershell
.\scripts\setup-local.ps1
```

El script instala dependencias, compila, comprueba tipos y, si falta la configuración, solicita la contraseña del administrador local de PostgreSQL (por defecto postgres). Puedes especificar otro usuario administrador con `-AdminUser nombre`. Crea una base nueva `presupuestos_local` y un rol de aplicación `presupuestos_app` con permisos limitados y contraseña aleatoria; guarda las credenciales en `apps/backend/.env`, excluido de Git. No modifica bases ni roles existentes. Si existe .env, verifica la conexión sin sobrescribirlo.

Si PowerShell bloquea la ejecución, revisa los scripts primero y ejecuta únicamente en un proceso temporal:

```powershell
powershell.exe -NoProfile -ExecutionPolicy Bypass -File .\scripts\setup-local.ps1
```

No cambies la política de ejecución global. Usa el mismo mecanismo para los otros scripts si fuera necesario.

## Arrancar y comprobar

En una terminal:

```powershell
.\scripts\start-local.ps1
```

Abre http://127.0.0.1:3000. Detén el sistema con Ctrl+C. En otra terminal, con los servicios iniciados:

```powershell
.\scripts\check-local.ps1
```

La prueba verifica PostgreSQL directamente, la API y la comunicación mediante el proxy del frontend, además de la página inicial. No prueba módulos comerciales.

## Si falla la preparación

- Comprueba el servicio mediante `Get-Service *postgres*` y la conexión en pgAdmin.
- Si existe la base o el rol pero no .env, el script se detiene sin modificarlos. Verifica su origen en pgAdmin; si son los correctos, configura manualmente el archivo a partir de `apps/backend/.env.example`, con las credenciales válidas, y vuelve a ejecutar la preparación. Nunca borres datos automáticamente.
- Una interrupción después de crear el rol o la base puede dejar recursos parciales. Revisa pgAdmin antes de reintentar. No se ejecutan DROP ni se cambian contraseñas existentes.
- El archivo .env contiene secretos locales en texto plano; mantenlo fuera de Git y protegido mediante los permisos de tu perfil de Windows. No compartas su contenido.
- Conserva y revisa el pnpm-lock.yaml generado en la primera instalación; las siguientes usan --frozen-lockfile. No apruebes scripts de instalación desconocidos.
- Si cambias puertos o nombres, adapta los scripts y next.config.ts; esta preparación está intencionalmente limitada a los valores locales predeterminados.

Comandos manuales: `pnpm install`, `pnpm build`, `pnpm check`, `pnpm dev`, `pnpm dev:frontend`, `pnpm dev:backend`. Consulta SQL de diagnóstico: `database/bootstrap/verify.sql`.

## Fase 02 — base de datos (candidata, pendiente de validación)

Después de revisar esta rama y preparar Fase 01, ejecutar en PowerShell:

```powershell
.\scripts\setup-local.ps1
.\scripts\setup-migrations.ps1
pnpm db:generate:initial
pnpm db:check
# Revisar y versionar SQL, journal, snapshots y pnpm-lock.yaml antes de aplicar.
pnpm db:migrate
pnpm db:status
pnpm db:seed
# Solo base local vacía destinada a datos ficticios:
pnpm db:seed:dev
pnpm db:test
```

`db:generate:initial` se ejecuta una sola vez; para cambios posteriores usar `db:generate` y revisar el SQL. El wrapper `scripts/database.ps1 -Action status` admite las mismas acciones. No utilizar drizzle-kit push. Si existen esquemas o credenciales parciales, detener y revisar; no se eliminan ni se reinician contraseñas. El migrador tiene CREATE en la base local y es propietario de sus tablas, no es superusuario ni BYPASSRLS. No cargar .env.migration en el proceso de aplicación.

La base candidata implementa iam, tenancy y audit: UUID globales y claves compuestas privadas, fechas UTC, actualización/versión por trigger, estados de archivado/revocación, catálogo de acciones y plantillas sin concesiones implícitas. Las reglas de rol e individuales comparten permission_rule. El rol runtime solo consulta proyecciones básicas y reglas propias en contexto; no puede escribir ni consultar identidad global, sesiones, invitaciones o auditoría. La autenticación, resolución de sesión, permisos por acción/campo/registro, escrituras controladas, auditoría automática y administración de plataforma se completarán en las fases 03/04. El contexto GUC es una barrera para consultas de la aplicación confiable, no protege de SQL arbitrario bajo la misma credencial. No exponer withTenant ni aceptar el actor desde el cliente. No se han habilitado endpoints privados.

La precisión económica/dimensional se prepara con numeric exacto por cadena y mm; los límites y escalas definitivos corresponden a la fase de cálculo. No se incluyen tablas de módulos posteriores. Las pruebas requieren PostgreSQL local y fixtures sintéticos, y no deben correr sobre datos reales. El seed estructural es repetible; el ficticio se niega si existen empresas. Los roles de prueba no son una matriz efectiva de autorización.

**Pendiente:** instalación y lockfile, compilación, generación de migraciones y metadatos, ejecución y pruebas en Windows/PostgreSQL. La rama no está validada ni lista para producción. Revisión humana del diff y de la seguridad antes de integrar.
