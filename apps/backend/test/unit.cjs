require('reflect-metadata');
const test = require('node:test');
const assert = require('node:assert/strict');
const { BadRequestException, NotFoundException } = require('@nestjs/common');
const { readConfiguration } = require('../dist/config/configuration.service');
const { strictObject, boundedText, uuid, oneOf } = require('../dist/common/validation/strict-object.pipe');
const { pageQuery, pageResult, CursorCodec } = require('../dist/common/pagination/pagination');
const { toProblem } = require('../dist/common/http/problem.filter');
const { AuditService } = require('../dist/audit/audit.service');

const env = { DB_HOST: '127.0.0.1', DB_NAME: 'presupuestos_local', DB_USER: 'presupuestos_app', DB_PASSWORD: 'synthetic-only' };
test('configuration validates local role, host, port and required credentials', () => {
  assert.equal(readConfiguration(env).port, 3001);
  for (const x of [{ DB_HOST: 'remote' }, { DB_USER: 'postgres' }, { PORT: '1e3' }, { DB_PASSWORD: '' }]) {
    assert.throws(() => readConfiguration({ ...env, ...x }));
  }
});
test('closed DTO and allowlisted filter reject extra, wrong types and arrays', () => {
  const shape = { name: boundedText(8), state: oneOf(['active', 'archived']) };
  assert.equal(strictObject({ name: 'demo', state: 'active' }, shape).name, 'demo');
  for (const value of [{ name: 'demo', state: 'active', tenant_id: 'x' }, { name: [], state: 'active' }, { name: 'demo', state: 'other' }, JSON.parse('{"name":"demo","state":"active","__proto__":{}}'), []]) {
    assert.throws(() => strictObject(value, shape), BadRequestException);
  }
  assert.throws(() => uuid('invalid'));
});
test('bounded pagination and no implicit totals', () => {
  assert.deepEqual(pageQuery({}), { limit: 50, cursor: undefined });
  for (const limit of ['0', '101', '01', '1e2', ['1','2'], 5]) assert.throws(() => pageQuery({ limit }));
  assert.throws(() => pageQuery({ order: 'cost' }));
  assert.deepEqual(pageResult([1,2,3], 2, String), { items: [1,2], has_more: true, next_cursor: '2' });
  assert.deepEqual(pageResult([], 2, String), { items: [], has_more: false, next_cursor: null });
});
test('cursor rejects tampering, expiry and different scope', () => {
  const scope = { tenant:'a', actor:'b', audience:'c', resource:'d', filterDigest:'e', order:'f', version:'1' };
  const codec = new CursorCodec(Buffer.alloc(32, 7), 100);
  const token = codec.encode(scope, { sort:'abc', id:'id' }, 1000);
  assert.deepEqual(codec.decode(scope, token, 1001), { sort:'abc', id:'id' });
  for (const key of Object.keys(scope)) assert.throws(() => codec.decode({ ...scope, [key]:'different' }, token, 1001));
  assert.throws(() => codec.decode(scope, token, 1100));
  assert.throws(() => codec.decode(scope, (token[0] === 'A' ? 'B' : 'A') + token.slice(1), 1001));
});
test('errors do not expose internal payload and not found is uniform', () => {
  const body = toProblem(new Error('private-sql'), 'correlation');
  assert.equal(body.status, 500);
  assert.ok(!JSON.stringify(body).includes('private-sql'));
  assert.deepEqual(toProblem(new NotFoundException('secret record'), 'x'), toProblem(new NotFoundException('other tenant'), 'x'));
});
test('audit uses provided transaction, derives actor and propagates failures', async () => {
  const id = '00000000-0000-4000-8000-000000000001';
  const context = { actorId:id, tenantId:id, membershipId:id };
  const event = { action:'quote.create', resourceType:'quote', requestId:id };
  let row;
  await new AuditService().recordSuccess({ insert: () => ({ values: async v => { row = v; } }) }, context, event);
  assert.equal(row.tenantId,id); assert.equal(row.actorMembershipId,id); assert.equal(row.outcome,'success'); assert.deepEqual(row.metadata,{});
  await assert.rejects(new AuditService().recordSuccess({ insert: () => ({ values: async () => { throw new Error('denied'); } }) }, context, event), /denied/);
});
