import config from './drizzle.config';
import { defineConfig } from 'drizzle-kit';
export default defineConfig({ ...config, schema: './src/database/schema/auth-baseline.ts' });
