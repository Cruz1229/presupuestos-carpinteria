# Presupuestos Carpintería

Base de desarrollo local para Windows 11: Next.js, NestJS, PostgreSQL y Drizzle ORM. Sin Docker, nube ni despliegue.

## Inicio local

Recomendado: Node.js 24 LTS y pnpm 10. Comprueba las versiones con `node -v` y `pnpm -v`.

1. Clona el repositorio y abre la carpeta en VS Code.
2. En pgAdmin, crea una base de datos nueva llamada `presupuestos_local` y un rol de inicio de sesión `presupuestos_app` con contraseña propia, sin privilegios administrativos. Mantén la base bajo el propietario administrador local. Otorga al rol solo CONNECT a esa base por ahora. Si ya existen esos nombres, verifica su propósito antes de reutilizarlos; no borres datos.
3. Desde la raíz, copia la configuración: `Copy-Item apps/backend/.env.example apps/backend/.env`. Abre el archivo .env y completa DB_PASSWORD con tu contraseña local; no subas ese archivo. Si la contraseña incluye # o espacios, usa comillas compatibles con dotenv.
4. Ejecuta `pnpm install`. Conserva el pnpm-lock.yaml generado y revísalo antes de incorporarlo a Git. Revisa los avisos de dependencias y scripts; no apruebes scripts de instalación desconocidos.
5. Ejecuta `pnpm dev` y visita http://127.0.0.1:3000.
6. Verifica también http://127.0.0.1:3001/health y http://127.0.0.1:3001/health/db. La segunda ruta consulta PostgreSQL con SELECT 1. Devuelve HTTP 503 si no puede conectarse.

Comandos: `pnpm check`, `pnpm build`, `pnpm dev:frontend`, `pnpm dev:backend`. Mantén el puerto backend en 3001 para coincidir con la reescritura del frontend. Si lo cambias, actualiza next.config.ts.

No hay tablas comerciales ni migraciones ejecutadas. La separación de roles de migración, RLS y módulos funcionales se implementará posteriormente. Las versiones de dependencias son rangos iniciales; instalación, lockfile y pruebas en Windows están pendientes.
