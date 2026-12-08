import { Injectable, OnModuleDestroy } from '@nestjs/common';
import { drizzle } from 'drizzle-orm/node-postgres';
import { sql } from 'drizzle-orm';
import { Pool } from 'pg';

function required(name: string): string {
  const value = process.env[name];
  if (!value?.trim()) throw new Error('Falta la variable ' + name + '.');
  return value;
}

@Injectable()
export class DatabaseService implements OnModuleDestroy {
  private readonly pool: Pool;
  private readonly db: ReturnType<typeof drizzle>;

  constructor() {
    const host = required('DB_HOST');
    if (host !== '127.0.0.1' && host !== 'localhost') {
      throw new Error('Esta configuración solo admite PostgreSQL local.');
    }
    const port = Number(process.env.DB_PORT ?? '5432');
    if (!Number.isInteger(port) || port < 1 || port > 65535) {
      throw new Error('DB_PORT no es válido.');
    }
    this.pool = new Pool({
      host,
      port,
      database: required('DB_NAME'),
      user: required('DB_USER'),
      password: required('DB_PASSWORD'),
      max: 5,
      connectionTimeoutMillis: 3000,
      query_timeout: 3000,
      statement_timeout: 3000,
    });
    this.pool.on('error', () => console.error('Conexión PostgreSQL inactiva interrumpida.'));
    this.db = drizzle(this.pool);
  }

  // Internal only: actorId must come from validated authentication (Fase 04).
  // Never expose this function or SQL callbacks as a controller endpoint.
  async withTenant<T>(
    actorId: string,
    tenantId: string,
    work: (tx: Parameters<Parameters<typeof this.db.transaction>[0]>[0]) => Promise<T>,
  ): Promise<T> {
    const uuid = /^[0-9a-f]{8}-[0-9a-f]{4}-[0-9a-f]{4}-[0-9a-f]{4}-[0-9a-f]{12}$/i;
    if (!uuid.test(actorId) || !uuid.test(tenantId)) throw new Error('Contexto inválido.');
    return this.db.transaction(async tx => {
      await tx.execute(sql`select set_config('app.actor_id', ${actorId.toLowerCase()}, true), set_config('app.tenant_id', ${tenantId.toLowerCase()}, true)`);
      const result = await tx.execute(sql`select tenancy.context_membership() as membership`);
      if (!result.rows[0]?.membership) throw new Error('Contexto no autorizado.');
      return work(tx);
    });
  }

  async ping(): Promise<void> {
    await this.db.execute(sql`select 1`);
  }

  async onModuleDestroy(): Promise<void> {
    await this.pool.end();
  }
}
