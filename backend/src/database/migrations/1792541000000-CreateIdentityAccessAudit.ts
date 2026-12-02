import type { MigrationInterface, QueryRunner } from 'typeorm';

const TABLE = 'ENGINE=InnoDB DEFAULT CHARSET=utf8mb4 COLLATE=utf8mb4_0900_ai_ci';

/**
 * Phase 2: identity (users, sessions, security events), access control (roles, permissions)
 * and the central audit log. The append-only triggers live in the next migration so that a
 * privilege failure there leaves these tables intact and the trigger step simply re-runnable.
 */
export class CreateIdentityAccessAudit1792541000000 implements MigrationInterface {
  name = 'CreateIdentityAccessAudit1792541000000';

  public async up(q: QueryRunner): Promise<void> {
    await q.query(`
      CREATE TABLE users (
        id                    BIGINT UNSIGNED NOT NULL AUTO_INCREMENT,
        type                  ENUM('STAFF','MEMBER') NOT NULL,
        login_id              VARCHAR(64)  NOT NULL COMMENT 'Staff username (lowercase) or Member ID (uppercase)',
        display_name          VARCHAR(120) NOT NULL,
        email                 VARCHAR(254) NULL,
        password_hash         VARCHAR(255) NULL COMMENT 'argon2id; NULL = no credential set yet',
        status                ENUM('ACTIVE','SUSPENDED','DEACTIVATED') NOT NULL DEFAULT 'ACTIVE',
        failed_login_count    INT UNSIGNED NOT NULL DEFAULT 0,
        locked_until          DATETIME(3)  NULL,
        must_change_password  TINYINT(1)   NOT NULL DEFAULT 0,
        password_changed_at   DATETIME(3)  NULL,
        last_login_at         DATETIME(3)  NULL,
        created_by            BIGINT UNSIGNED NULL,
        created_at            DATETIME(3)  NOT NULL DEFAULT CURRENT_TIMESTAMP(3),
        updated_at            DATETIME(3)  NOT NULL DEFAULT CURRENT_TIMESTAMP(3) ON UPDATE CURRENT_TIMESTAMP(3),
        version               INT UNSIGNED NOT NULL DEFAULT 1,
        PRIMARY KEY (id),
        UNIQUE KEY uq_users_login_id (login_id),
        UNIQUE KEY uq_users_email (email),
        KEY ix_users_type_status (type, status),
        CONSTRAINT fk_users_created_by FOREIGN KEY (created_by) REFERENCES users (id)
      ) ${TABLE}`);

    await q.query(`
      CREATE TABLE roles (
        id          BIGINT UNSIGNED NOT NULL AUTO_INCREMENT,
        \`key\`     VARCHAR(64)  NOT NULL,
        name        VARCHAR(100) NOT NULL,
        description VARCHAR(255) NULL,
        is_system   TINYINT(1)   NOT NULL DEFAULT 0,
        created_at  DATETIME(3)  NOT NULL DEFAULT CURRENT_TIMESTAMP(3),
        updated_at  DATETIME(3)  NOT NULL DEFAULT CURRENT_TIMESTAMP(3) ON UPDATE CURRENT_TIMESTAMP(3),
        PRIMARY KEY (id),
        UNIQUE KEY uq_roles_key (\`key\`)
      ) ${TABLE}`);

    await q.query(`
      CREATE TABLE permissions (
        id          BIGINT UNSIGNED NOT NULL AUTO_INCREMENT,
        \`key\`     VARCHAR(100) NOT NULL,
        description VARCHAR(255) NOT NULL,
        PRIMARY KEY (id),
        UNIQUE KEY uq_permissions_key (\`key\`)
      ) ${TABLE}`);

    await q.query(`
      CREATE TABLE role_permissions (
        role_id       BIGINT UNSIGNED NOT NULL,
        permission_id BIGINT UNSIGNED NOT NULL,
        PRIMARY KEY (role_id, permission_id),
        CONSTRAINT fk_rp_role FOREIGN KEY (role_id) REFERENCES roles (id) ON DELETE CASCADE,
        CONSTRAINT fk_rp_permission FOREIGN KEY (permission_id) REFERENCES permissions (id) ON DELETE CASCADE
      ) ${TABLE}`);

    await q.query(`
      CREATE TABLE user_roles (
        user_id    BIGINT UNSIGNED NOT NULL,
        role_id    BIGINT UNSIGNED NOT NULL,
        granted_by BIGINT UNSIGNED NULL,
        granted_at DATETIME(3) NOT NULL DEFAULT CURRENT_TIMESTAMP(3),
        PRIMARY KEY (user_id, role_id),
        KEY ix_user_roles_role (role_id),
        CONSTRAINT fk_ur_user FOREIGN KEY (user_id) REFERENCES users (id),
        CONSTRAINT fk_ur_role FOREIGN KEY (role_id) REFERENCES roles (id),
        CONSTRAINT fk_ur_granted_by FOREIGN KEY (granted_by) REFERENCES users (id)
      ) ${TABLE}`);

    await q.query(`
      CREATE TABLE sessions (
        id             CHAR(36)     NOT NULL,
        user_id        BIGINT UNSIGNED NOT NULL,
        family_id      CHAR(36)     NOT NULL COMMENT 'All rotations of one login share a family',
        refresh_hash   CHAR(64)     NOT NULL COMMENT 'SHA-256 of the refresh token; the token itself is never stored',
        expires_at     DATETIME(3)  NOT NULL,
        created_at     DATETIME(3)  NOT NULL DEFAULT CURRENT_TIMESTAMP(3),
        rotated_at     DATETIME(3)  NULL,
        revoked_at     DATETIME(3)  NULL,
        revoked_reason VARCHAR(40)  NULL,
        replaced_by    CHAR(36)     NULL,
        ip             VARCHAR(45)  NULL,
        user_agent     VARCHAR(255) NULL,
        PRIMARY KEY (id),
        UNIQUE KEY uq_sessions_refresh_hash (refresh_hash),
        KEY ix_sessions_user (user_id, revoked_at),
        KEY ix_sessions_family (family_id),
        CONSTRAINT fk_sessions_user FOREIGN KEY (user_id) REFERENCES users (id)
      ) ${TABLE}`);

    await q.query(`
      CREATE TABLE auth_events (
        id                 BIGINT UNSIGNED NOT NULL AUTO_INCREMENT,
        user_id            BIGINT UNSIGNED NULL,
        login_id_attempted VARCHAR(64)  NULL,
        event              VARCHAR(40)  NOT NULL,
        detail             VARCHAR(255) NULL,
        session_id         CHAR(36)     NULL,
        ip                 VARCHAR(45)  NULL,
        user_agent         VARCHAR(255) NULL,
        request_id         VARCHAR(128) NULL,
        created_at         DATETIME(3)  NOT NULL DEFAULT CURRENT_TIMESTAMP(3),
        PRIMARY KEY (id),
        KEY ix_auth_events_user (user_id, created_at),
        KEY ix_auth_events_event (event, created_at),
        KEY ix_auth_events_ip (ip, created_at),
        CONSTRAINT fk_auth_events_user FOREIGN KEY (user_id) REFERENCES users (id)
      ) ${TABLE}`);

    await q.query(`
      CREATE TABLE audit_logs (
        id            CHAR(36)     NOT NULL,
        occurred_at   DATETIME(3)  NOT NULL DEFAULT CURRENT_TIMESTAMP(3),
        actor_type    ENUM('USER','SYSTEM') NOT NULL,
        actor_user_id BIGINT UNSIGNED NULL,
        action        VARCHAR(100) NOT NULL,
        entity_type   VARCHAR(60)  NOT NULL,
        entity_id     VARCHAR(64)  NULL,
        before_data   JSON         NULL,
        after_data    JSON         NULL,
        reason        VARCHAR(500) NULL,
        module        VARCHAR(40)  NOT NULL,
        request_id    VARCHAR(128) NULL,
        ip            VARCHAR(45)  NULL,
        user_agent    VARCHAR(255) NULL,
        PRIMARY KEY (id),
        KEY ix_audit_entity (entity_type, entity_id, occurred_at),
        KEY ix_audit_actor (actor_user_id, occurred_at),
        KEY ix_audit_action (action, occurred_at),
        KEY ix_audit_request (request_id),
        KEY ix_audit_occurred (occurred_at),
        CONSTRAINT fk_audit_actor FOREIGN KEY (actor_user_id) REFERENCES users (id)
      ) ${TABLE}`);
  }

  public async down(q: QueryRunner): Promise<void> {
    for (const table of ['audit_logs', 'auth_events', 'sessions', 'user_roles', 'role_permissions', 'permissions', 'roles', 'users']) {
      await q.query(`DROP TABLE ${table}`);
    }
  }
}
