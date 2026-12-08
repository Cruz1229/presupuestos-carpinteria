import { Injectable } from '@nestjs/common';

export function readConfiguration(env: NodeJS.ProcessEnv) {
  const required = (name: string) => {
    const value = env[name];
    if (!value?.trim()) throw new Error('Falta la variable ' + name + '.');
    return value;
  };
  const port = (name: string, fallback: string) => {
    const value = env[name] ?? fallback;
    if (!/^[0-9]+$/.test(value) || Number(value) < 1 || Number(value) > 65535) {
      throw new Error(name + ' no es válido.');
    }
    return Number(value);
  };
  const host = required('DB_HOST');
  if (host !== '127.0.0.1' && host !== 'localhost') throw new Error('Solo PostgreSQL local.');
  const user = required('DB_USER');
  const database = required('DB_NAME');
  if (user !== 'presupuestos_app' || database !== 'presupuestos_local') {
    throw new Error('Se requiere la base local y el rol runtime de aplicación.');
  }
  return Object.freeze({
    port: port('PORT', '3001'),
    database: Object.freeze({ host, port: port('DB_PORT', '5432'), database, user,
      password: required('DB_PASSWORD'), max: 5, connectionTimeoutMillis: 3000,
      query_timeout: 3000, statement_timeout: 3000 }),
  });
}

@Injectable()
export class ConfigurationService {
  readonly values = readConfiguration(process.env);
}
