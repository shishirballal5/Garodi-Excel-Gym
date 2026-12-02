import { join } from 'node:path';
import type { DataSourceOptions } from 'typeorm';

export interface DbSettings {
  host: string;
  port: number;
  username: string;
  password: string;
  database: string;
  ssl: boolean;
  poolSize: number;
  logQueries: boolean;
}

/**
 * Single source of truth for MySQL connection options, shared by the Nest app
 * and the TypeORM CLI (migrations). Schema changes only ever happen through migrations.
 */
export function buildDataSourceOptions(db: DbSettings): DataSourceOptions {
  return {
    type: 'mysql',
    host: db.host,
    port: db.port,
    username: db.username,
    password: db.password,
    database: db.database,
    charset: 'utf8mb4_0900_ai_ci',
    // Store and read every DATETIME as UTC; business dates use DATE columns.
    timezone: 'Z',
    // DATE columns stay 'YYYY-MM-DD' strings so no timezone shift can move a membership date.
    dateStrings: ['DATE'],
    // DECIMAL and BIGINT come back as strings; money is converted to integer paise in code.
    supportBigNumbers: true,
    bigNumberStrings: true,
    ssl: db.ssl ? { rejectUnauthorized: true } : undefined,
    poolSize: db.poolSize,
    synchronize: false,
    migrationsRun: false,
    migrationsTableName: 'schema_migrations',
    migrations: [join(__dirname, 'migrations', '*.{ts,js}')],
    entities: [join(__dirname, '..', '**', '*.entity.{ts,js}')],
    logging: db.logQueries ? ['query', 'error', 'warn'] : ['error', 'warn'],
  };
}
