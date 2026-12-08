import { ArgumentsHost, Catch, ExceptionFilter, HttpException } from '@nestjs/common';
import { randomUUID } from 'node:crypto';

const problems: Record<number, [string, string, string]> = {
  400: ['BAD-REQUEST', 'bad-request', 'Solicitud inválida'],
  401: ['AUTH-REQUIRED', 'auth-required', 'Autenticación requerida'],
  403: ['ACTION-DENIED', 'action-denied', 'Operación no permitida'],
  404: ['NOT-AVAILABLE', 'not-available', 'Recurso no disponible'],
  405: ['METHOD-NOT-ALLOWED', 'method-not-allowed', 'Método no permitido'],
  409: ['STATE-CONFLICT', 'state-conflict', 'Conflicto de estado'],
  410: ['EXPIRED', 'expired', 'Operación expirada'],
  413: ['PAYLOAD-LIMIT', 'payload-limit', 'Solicitud demasiado grande'],
  415: ['FORMAT', 'format', 'Formato no admitido'],
  422: ['VALIDATION', 'validation', 'Datos no válidos'],
  429: ['RATE-LIMIT', 'rate-limit', 'Demasiadas solicitudes'],
  500: ['INTERNAL', 'internal', 'Error interno'],
  503: ['TEMPORARY', 'temporary', 'Servicio temporalmente no disponible'],
};

export const correlationIds = new WeakMap<object, string>();

export function toProblem(exception: unknown, correlationId: string) {
  const candidate = exception instanceof HttpException ? exception.getStatus() : 500;
  const status = Object.prototype.hasOwnProperty.call(problems, candidate) ? candidate : 500;
  const [code, type, title] = problems[status];
  return { type: 'urn:presupuestos:problem:' + type, title, status,
    code: 'E25-' + code, correlation_id: correlationId };
}

@Catch()
export class ProblemFilter implements ExceptionFilter {
  catch(exception: unknown, host: ArgumentsHost) {
    const http = host.switchToHttp();
    const req = http.getRequest<object>();
    const res = http.getResponse();
    if (res.headersSent) { res.end(); return; }
    const id = correlationIds.get(req) ?? randomUUID();
    const body = toProblem(exception, id);
    res.setHeader('X-Correlation-ID', id);
    res.setHeader('Cache-Control', 'no-store');
    res.status(body.status).type('application/problem+json').json(body);
  }
}
