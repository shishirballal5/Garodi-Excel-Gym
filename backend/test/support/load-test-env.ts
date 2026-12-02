import { existsSync, readFileSync } from 'node:fs';
import { resolve } from 'node:path';
import { parseEnv } from 'node:util';

/**
 * Loads backend/.env.test before any module is imported, and points ConfigModule at it.
 * Refuses to run against anything but a database whose name ends in "_test",
 * because the suite drops every table before migrating.
 */
const file = resolve(__dirname, '..', '..', '.env.test');
if (!existsSync(file)) {
  throw new Error('backend/.env.test not found. Copy .env.test.example to .env.test and point it at a disposable database.');
}
// Jest gives each test file its own copy of process.env, which process.loadEnvFile() does not write to.
Object.assign(process.env, parseEnv(readFileSync(file, 'utf8')));
process.env.ENV_FILE = '.env.test';

if (!process.env.DB_NAME?.endsWith('_test')) {
  throw new Error(`Refusing to run e2e tests: DB_NAME "${process.env.DB_NAME}" must end with "_test".`);
}
