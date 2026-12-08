import { Injectable, OnModuleDestroy, NotFoundException } from '@nestjs/common';
import { drizzle } from 'drizzle-orm/node-postgres';
import { sql } from 'drizzle-orm';
import { Pool } from 'pg';

import { ConfigurationService } from '../config/configuration.service';
import { uuid } from '../common/validation/strict-object.pipe';

export type TenantTransaction = Parameters<Parameters<ReturnType<typeof drizzle>['transaction']>[0]>[0];
export interface TenantContext {
  readonly actorId: string;
  readonly tenantId: string;
  readonly membershipId: string;
}

@Injectable()
export class DatabaseService implements OnModuleDestroy {
  private readonly pool: Pool;
  private readonly db: ReturnType<typeof drizzle>;

  constructor(config: ConfigurationService) {
    this.pool = new Pool(config.values.database);
    this.pool.on('error', () => console.error('Conexión PostgreSQL inactiva interrumpida.'));
    this.db = drizzle(this.pool);
  }

  // Internal only: actorId must come from validated authentication (Fase 04).
  // Never expose this function or SQL callbacks as a controller endpoint.
  async withTenant<T>(
    actorId: string,
    tenantId: string,
    work: (tx: TenantTransaction, context: TenantContext) => Promise<T>,
  ): Promise<T> {
    actorId = uuid(actorId);
    tenantId = uuid(tenantId);
    return this.db.transaction(async tx => {
      await tx.execute(sql`select set_config('app.actor_id', ${actorId.toLowerCase()}, true), set_config('app.tenant_id', ${tenantId.toLowerCase()}, true)`);
      const result = await tx.execute(sql`select tenancy.context_membership() as membership`);
      const membership = result.rows[0]?.membership;
      if (typeof membership !== 'string') throw new NotFoundException();
      return work(tx, Object.freeze({ actorId, tenantId, membershipId: uuid(membership) }));
    });
  }

  async ping(): Promise<void> {
    await this.db.execute(sql`select 1`);
  }

  async onModuleDestroy(): Promise<void> {
    await this.pool.end();
  }
}
