// C17 §5.2. Núcleo puro, no reemplaza sesión, RLS, suscripción ni auditoría.
export type Scope = 'all' | 'own' | 'assigned' | 'own_or_assigned';
export interface Rule {
  tenantId: string;
  actionCode: string;
  effect: 'allow' | 'deny';
  scope: Scope;
  fieldMask: readonly string[];
  expiresAt: Date | null;
  revokedAt: Date | null;
}
export interface AccessRequest {
  tenantId: string;
  resourceTenantId: string;
  membershipId: string;
  ownerMembershipId: string | null;
  assignedMembershipIds: readonly string[];
  actionCode: string;
  fields: readonly string[];
  knownFields: readonly string[];
  now: Date;
}
const validField = (s: string) => typeof s === 'string' && /^[a-z][a-z0-9_]*$/.test(s);
const validAction = (s: string) => typeof s === 'string' && /^[a-z][a-z0-9_]*\.[a-z][a-z0-9_]*$/.test(s);
function coversScope(rule: Rule, req: AccessRequest): boolean {
  const own = req.ownerMembershipId === req.membershipId;
  const assigned = req.assignedMembershipIds.includes(req.membershipId);
  switch (rule.scope) {
    case 'all': return true;
    case 'own': return own;
    case 'assigned': return assigned;
    case 'own_or_assigned': return own || assigned;
    default: return false;
  }
}
// Recibe exclusivamente reglas vigentes del miembro y sus roles activos,
// relaciones y lista de campos provenientes del servidor, nunca del DTO.
// Convención conservadora: máscara vacía concede solo una acción sin campos;
// denegación con máscara vacía deniega la acción entera.
export function permits(req: AccessRequest, rules: readonly Rule[]): boolean {
  const now = req.now.getTime();
  if (!Number.isFinite(now) || !req.tenantId || !req.membershipId ||
      req.resourceTenantId !== req.tenantId || !validAction(req.actionCode) ||
      req.fields.some(f => !validField(f) || !req.knownFields.includes(f))) return false;
  const applicable: Rule[] = [];
  for (const rule of rules) {
    if (rule.tenantId !== req.tenantId || rule.actionCode !== req.actionCode) continue;
    if (!['allow', 'deny'].includes(rule.effect) ||
        !['all', 'own', 'assigned', 'own_or_assigned'].includes(rule.scope) ||
        !Array.isArray(rule.fieldMask) || rule.fieldMask.some(f => !validField(f) || !req.knownFields.includes(f)) ||
        (rule.expiresAt !== null && !Number.isFinite(rule.expiresAt.getTime()))) return false;
    if (rule.revokedAt !== null || (rule.expiresAt !== null && now >= rule.expiresAt.getTime())) continue;
    if (coversScope(rule, req)) applicable.push(rule);
  }
  if (applicable.some(r => r.effect === 'deny' && r.fieldMask.length === 0)) return false;
  if (req.fields.length === 0) return applicable.some(r => r.effect === 'allow' && r.fieldMask.length === 0)
    && !applicable.some(r => r.effect === 'deny');
  return req.fields.every(field =>
    applicable.some(r => r.effect === 'allow' && r.fieldMask.includes(field)) &&
    !applicable.some(r => r.effect === 'deny' && r.fieldMask.includes(field)));
}
