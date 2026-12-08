import { Injectable } from '@nestjs/common';
import { TenantContext, TenantTransaction } from '../database/database.service';
import { auditEvents } from '../database/schema/audit';
import { invalid, uuid } from '../common/validation/strict-object.pipe';

export interface AuditSuccess {
  action: string;
  resourceType: string;
  resourceId?: string;
  requestId: string;
}

// Intentionally internal. No direct runtime insert grant exists in Phase 02.
// Phase 04 must provide a narrowly authorized writer and real authentication.
// Until then any attempted write fails closed, causing the outer TX to roll back.
@Injectable()
export class AuditService {
  async recordSuccess(tx: TenantTransaction, context: TenantContext, event: AuditSuccess): Promise<void> {
    const identifier = (v: string) => {
      if (typeof v !== 'string' || !/^[a-z][a-z0-9_.:-]{0,79}$/.test(v)) return invalid();
      return v;
    };
    await tx.insert(auditEvents).values({
      tenantId: uuid(context.tenantId), actorUserId: uuid(context.actorId),
      actorMembershipId: uuid(context.membershipId), action: identifier(event.action),
      resourceType: identifier(event.resourceType),
      resourceId: event.resourceId === undefined ? null : uuid(event.resourceId),
      requestId: uuid(event.requestId), outcome: 'success', metadata: {},
    });
  }
}
