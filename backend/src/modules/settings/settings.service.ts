import { Injectable } from '@nestjs/common';
import { InjectDataSource } from '@nestjs/typeorm';
import type { DataSource, EntityManager } from 'typeorm';

/** Reads runtime business settings from app_settings. Values are always read fresh, so admin changes apply immediately. */
@Injectable()
export class SettingsService {
  constructor(@InjectDataSource() private readonly db: DataSource) {}

  async get<T>(key: string, fallback: T, manager: EntityManager = this.db.manager): Promise<T> {
    const rows: { value: unknown }[] = await manager.query('SELECT value FROM app_settings WHERE `key` = ?', [key]);
    const value = rows[0]?.value;
    return value === undefined || value === null ? fallback : (value as T);
  }

  async getNumber(key: string, fallback: number, manager?: EntityManager): Promise<number> {
    const v = await this.get<unknown>(key, fallback, manager);
    return typeof v === 'number' && Number.isFinite(v) ? v : fallback;
  }

  async getBoolean(key: string, fallback: boolean, manager?: EntityManager): Promise<boolean> {
    const v = await this.get<unknown>(key, fallback, manager);
    return typeof v === 'boolean' ? v : fallback;
  }
}
