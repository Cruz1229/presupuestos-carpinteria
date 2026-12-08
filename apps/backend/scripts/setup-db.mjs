import { randomBytes } from 'node:crypto';
import { readFile, writeFile, access } from 'node:fs/promises';
import { fileURLToPath } from 'node:url';
import dotenv from 'dotenv';
import pg from 'pg';

const envFile = fileURLToPath(new URL('../.env', import.meta.url));
const DB = 'presupuestos_local';
const ROLE = 'presupuestos_app';
const host = '127.0.0.1';
const port = 5432;
const { Client } = pg;
const safeError = (message) => new Error(message);
let phase = 'validacion inicial';

async function exists(path) {
  try { await access(path); return true; }
  catch (error) { if (error.code === 'ENOENT') return false; throw error; }
}

async function verify() {
  phase = 'verificacion de credenciales y conexion';
  const cfg = dotenv.parse(await readFile(envFile));
  if (cfg.DB_HOST !== host || cfg.DB_PORT !== String(port) ||
      cfg.DB_NAME !== DB || cfg.DB_USER !== ROLE || cfg.PORT !== '3001' ||
      !cfg.DB_PASSWORD) {
    throw safeError('El archivo .env no coincide con la configuracion local esperada. Revisalo manualmente.');
  }
  const client = new Client({
    host, port, user: ROLE, database: DB, password: cfg.DB_PASSWORD,
    connectionTimeoutMillis: 5000, statement_timeout: 5000,
  });
  try {
    await client.connect();
    const { rows } = await client.query(
      'select current_database() as db, current_user as role, 1 as ok'
    );
    if (rows[0]?.db !== DB || rows[0]?.role !== ROLE || rows[0]?.ok !== 1) {
      throw safeError('La conexion no corresponde a la base y al rol esperados.');
    }
    console.log('PostgreSQL: conexion correcta con el usuario de aplicacion.');
  } finally {
    await client.end();
  }
}

async function setup() {
  if (await exists(envFile)) return verify();
  const admin = process.env.PRESUPUESTOS_SETUP_USER;
  const password = process.env.PRESUPUESTOS_SETUP_PASSWORD;
  delete process.env.PRESUPUESTOS_SETUP_PASSWORD;
  delete process.env.PRESUPUESTOS_SETUP_USER;
  if (!admin || !password) {
    throw safeError('Ejecuta scripts/setup-local.ps1 para introducir las credenciales locales.');
  }
  const client = new Client({
    host, port, user: admin, password, database: 'postgres',
    connectionTimeoutMillis: 5000, statement_timeout: 30000,
  });
  const appPassword = randomBytes(32).toString('hex');
  phase = 'conexion administrativa';
  try {
    await client.connect();
    phase = 'comprobacion de nombres existentes';
    const { rows } = await client.query(
      'select exists(select 1 from pg_roles where rolname = $1) as role_exists, exists(select 1 from pg_database where datname = $2) as db_exists',
      [ROLE, DB]
    );
    if (rows[0].role_exists || rows[0].db_exists) {
      throw safeError('La base o el rol ya existe y no hay .env. No se modifico nada. Revisa pgAdmin y recupera o configura .env manualmente.');
    }
    phase = 'creacion del rol';
    // The only interpolated value is 64 lowercase hexadecimal characters from randomBytes.
    await client.query("CREATE ROLE presupuestos_app LOGIN NOSUPERUSER NOCREATEDB NOCREATEROLE NOREPLICATION NOBYPASSRLS PASSWORD '" + appPassword + "'");
    phase = 'creacion de la base';
    await client.query('CREATE DATABASE presupuestos_local');
    phase = 'permisos de la base';
    await client.query('REVOKE ALL ON DATABASE presupuestos_local FROM PUBLIC');
    await client.query('GRANT CONNECT ON DATABASE presupuestos_local TO presupuestos_app');
    phase = 'escritura de configuracion local';
    await writeFile(envFile,
      'PORT=3001\nDB_HOST=127.0.0.1\nDB_PORT=5432\nDB_NAME=presupuestos_local\nDB_USER=presupuestos_app\nDB_PASSWORD=' + appPassword + '\n',
      { encoding: 'utf8', flag: 'wx', mode: 0o600 }
    );
  } finally {
    await client.end();
  }
  await verify();
}

try {
  if (process.argv.includes('--verify')) await verify();
  else await setup();
} catch (error) {
  // Never print SQL statements, connection strings or passwords.
  const known = ['La base o el rol ya existe', 'El archivo .env', 'La conexion no corresponde', 'Ejecuta scripts/'];
  const message = typeof error?.message === 'string' ? error.message : '';
  console.error(known.some(prefix => message.startsWith(prefix))
    ? message
    : 'Error durante: ' + phase + '. Codigo: ' + (typeof error?.code === 'string' && /^[A-Za-z0-9_]+$/.test(error.code) ? error.code : 'LOCAL'));
  console.error('No se eliminan bases ni roles automaticamente. Si hubo una creacion parcial, revisa pgAdmin antes de repetir.');
  process.exitCode = 1;
}
