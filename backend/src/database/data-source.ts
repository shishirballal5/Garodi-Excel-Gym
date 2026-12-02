import 'reflect-metadata';
import { existsSync } from 'node:fs';
import { resolve } from 'node:path';
import { DataSource } from 'typeorm';
import { validateEnv } from '../config/env.validation';
import { buildDataSourceOptions } from './typeorm-options';

/**
 * DataSource used by the TypeORM CLI and seed scripts (outside Nest).
 * Loads backend/.env when present; real environments inject variables directly.
 */
const envFile = resolve(__dirname, '..', '..', process.env.ENV_FILE ?? '.env');
if (existsSync(envFile)) process.loadEnvFile(envFile);

const env = validateEnv(process.env);

export default new DataSource(
  buildDataSourceOptions({
    host: env.DB_HOST,
    port: env.DB_PORT,
    username: env.DB_USER,
    password: env.DB_PASSWORD,
    database: env.DB_NAME,
    ssl: env.DB_SSL,
    poolSize: env.DB_POOL_SIZE,
    logQueries: env.DB_LOG_QUERIES,
  }),
);
