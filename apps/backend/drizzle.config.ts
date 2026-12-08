import { defineConfig } from 'drizzle-kit';
import { readFileSync } from 'node:fs';
import { parse } from 'dotenv';

// Generation and inspection are offline. Connection commands require the separate file.
const cfg = (() => {
  try { return parse(readFileSync('.env.migration')); }
  catch (error) {
    if ((error as NodeJS.ErrnoException).code === 'ENOENT') return undefined;
    throw error;
  }
})();
if (cfg && (cfg.DB_HOST !== '127.0.0.1' || cfg.DB_PORT !== '5432' ||
  cfg.DB_NAME !== 'presupuestos_local' || cfg.DB_USER !== 'presupuestos_migrator' || !cfg.DB_PASSWORD)) {
  throw new Error('Configuración de migración local inválida.');
}
export default defineConfig({
  dialect: 'postgresql',
  schema: './src/database/schema/index.ts',
  out: '../../database/migrations',
  schemaFilter: ['iam', 'tenancy', 'audit'],
  migrations: { schema: 'drizzle', table: '__drizzle_migrations' },
  strict: true,
  verbose: false,
  ...(cfg ? { dbCredentials: {
    host: cfg.DB_HOST, port: Number(cfg.DB_PORT), database: cfg.DB_NAME,
    user: cfg.DB_USER, password: cfg.DB_PASSWORD,
  } } : {}),
});
