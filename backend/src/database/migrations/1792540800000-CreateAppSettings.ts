import type { MigrationInterface, QueryRunner } from 'typeorm';

/**
 * Phase 1 baseline: runtime-editable business settings (timezone policy, PIN login,
 * freeze limits, etc.). Values are JSON so a setting can be a number, boolean or object.
 */
export class CreateAppSettings1792540800000 implements MigrationInterface {
  name = 'CreateAppSettings1792540800000';

  public async up(queryRunner: QueryRunner): Promise<void> {
    await queryRunner.query(`
      CREATE TABLE app_settings (
        \`key\`       VARCHAR(100)    NOT NULL,
        value         JSON            NOT NULL,
        description   VARCHAR(255)    NOT NULL,
        updated_by    BIGINT UNSIGNED NULL,
        created_at    DATETIME(3)     NOT NULL DEFAULT CURRENT_TIMESTAMP(3),
        updated_at    DATETIME(3)     NOT NULL DEFAULT CURRENT_TIMESTAMP(3) ON UPDATE CURRENT_TIMESTAMP(3),
        PRIMARY KEY (\`key\`)
      ) ENGINE=InnoDB DEFAULT CHARSET=utf8mb4 COLLATE=utf8mb4_0900_ai_ci
    `);
  }

  public async down(queryRunner: QueryRunner): Promise<void> {
    await queryRunner.query('DROP TABLE app_settings');
  }
}
