import { INestApplication, RequestMethod } from '@nestjs/common';
import { randomUUID } from 'node:crypto';
import { IncomingMessage, ServerResponse } from 'node:http';
import { correlationIds, ProblemFilter } from './problem.filter';

export function configureHttp(app: INestApplication) {
  // Preserve Phase 01 diagnostics and frontend proxy. All future business routes use /api/v1.
  app.setGlobalPrefix('api/v1', { exclude: [
    { path: 'health', method: RequestMethod.ALL },
    { path: 'health/db', method: RequestMethod.ALL },
  ] });
  app.use((req: IncomingMessage, res: ServerResponse, next: () => void) => {
    const id = randomUUID();
    correlationIds.set(req, id);
    res.setHeader('X-Correlation-ID', id);
    res.setHeader('Cache-Control', 'no-store');
    res.setHeader('X-Content-Type-Options', 'nosniff');
    const started = process.hrtime.bigint();
    let emitted = false;
    const log = (outcome: string) => {
      if (emitted) return;
      emitted = true;
      // Do not log URL, query, headers, body, user IDs, raw errors or credentials.
      console.log(JSON.stringify({ event: 'http.request', correlation_id: id,
        outcome, status: res.statusCode, duration_ms: Number(process.hrtime.bigint() - started) / 1e6 }));
    };
    res.once('finish', () => log('finished'));
    res.once('close', () => log(res.writableFinished ? 'finished' : 'aborted'));
    next();
  });
  app.useGlobalFilters(new ProblemFilter());
}
