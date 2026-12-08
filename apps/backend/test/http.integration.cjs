require('reflect-metadata');
const test = require('node:test');
const assert = require('node:assert/strict');
const { Module, Controller, Get } = require('@nestjs/common');
const { NestFactory } = require('@nestjs/core');
const { configureHttp } = require('../dist/common/http/configure-http');
const { HealthController } = require('../dist/health/health.controller');
const { DatabaseService } = require('../dist/database/database.service');

test('real HTTP server with simulated database: health, versioning, validation and safe errors', async () => {
  let unavailable = false;
  class ProbeController { probe() { return { data: 'synthetic' }; } }
  Get()(ProbeController.prototype, 'probe', Object.getOwnPropertyDescriptor(ProbeController.prototype, 'probe'));
  Controller('probe')(ProbeController);
  class TestModule {}
  Module({ controllers:[HealthController, ProbeController], providers:[{ provide:DatabaseService,
    useValue:{ ping:async () => { if (unavailable) throw new Error('secret database detail'); } } }] })(TestModule);
  const app = await NestFactory.create(TestModule, { logger:false, abortOnError:false });
  configureHttp(app);
  try {
    await app.listen(0, '127.0.0.1');
    const url = await app.getUrl();
    const r = await fetch(url+'/health', { headers:{ 'X-Correlation-ID':'untrusted' } });
    assert.equal(r.status, 200); assert.equal((await r.json()).status,'ok');
    assert.match(r.headers.get('x-correlation-id'), /^[a-f0-9-]{36}$/);
    assert.notEqual(r.headers.get('x-correlation-id'),'untrusted');
    assert.equal(r.headers.get('cache-control'),'no-store');
    assert.equal((await fetch(url+'/api/v1/probe')).status,200);
    assert.equal((await fetch(url+'/probe')).status,404);
    assert.equal((await fetch(url+'/health?unexpected=secret')).status,400);
    unavailable = true;
    const failure = await fetch(url+'/health/db');
    assert.equal(failure.status,503); assert.match(failure.headers.get('content-type'), /application\/problem\+json/);
    const error = await failure.json();
    assert.equal(error.code,'E25-TEMPORARY');
    assert.equal(error.correlation_id,failure.headers.get('x-correlation-id'));
    assert.ok(!JSON.stringify(error).includes('secret'));
  } finally { await app.close(); }
});
