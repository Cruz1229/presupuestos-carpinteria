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

No hay tablas comerciales ni migraciones ejecutadas. La separación de roles de migración, RLS y módulos funcionales se implementará posteriormente. La instalación, el lockfile y la ejecución de los scripts en Windows siguen pendientes de validación.
