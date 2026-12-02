import type { MigrationInterface, QueryRunner } from 'typeorm';

const TABLE = 'ENGINE=InnoDB DEFAULT CHARSET=utf8mb4 COLLATE=utf8mb4_0900_ai_ci';

/**
 * Phase 3: members, membership plans (admin-editable, tax-aware), memberships with plan snapshots,
 * the membership event history, freezes (R3), scheduled downgrades (R2) and scheduled-job bookkeeping.
 */
export class CreateMembersPlansMemberships1792627200000 implements MigrationInterface {
  name = 'CreateMembersPlansMemberships1792627200000';

  public async up(q: QueryRunner): Promise<void> {
    await q.query(`
      CREATE TABLE member_code_sequences (
        prefix     VARCHAR(10)     NOT NULL,
        next_value BIGINT UNSIGNED NOT NULL,
        PRIMARY KEY (prefix)
      ) ${TABLE}`);
    await q.query("INSERT INTO member_code_sequences (prefix, next_value) VALUES ('GEG', 1)");

    await q.query(`
      CREATE TABLE members (
        id            BIGINT UNSIGNED NOT NULL AUTO_INCREMENT,
        user_id       BIGINT UNSIGNED NOT NULL,
        member_code   VARCHAR(20)  NOT NULL,
        full_name     VARCHAR(120) NOT NULL,
        phone_e164    VARCHAR(16)  NOT NULL,
        email         VARCHAR(254) NULL,
        date_of_birth DATE         NULL,
        gender        ENUM('FEMALE','MALE','OTHER','UNDISCLOSED') NULL,
        joined_on     DATE         NOT NULL,
        status        ENUM('ACTIVE','SUSPENDED','ARCHIVED') NOT NULL DEFAULT 'ACTIVE',
        archived_at   DATETIME(3)  NULL,
        created_by    BIGINT UNSIGNED NULL,
        updated_by    BIGINT UNSIGNED NULL,
        created_at    DATETIME(3)  NOT NULL DEFAULT CURRENT_TIMESTAMP(3),
        updated_at    DATETIME(3)  NOT NULL DEFAULT CURRENT_TIMESTAMP(3) ON UPDATE CURRENT_TIMESTAMP(3),
        version       INT UNSIGNED NOT NULL DEFAULT 1,
        PRIMARY KEY (id),
        UNIQUE KEY uq_members_user (user_id),
        UNIQUE KEY uq_members_code (member_code),
        UNIQUE KEY uq_members_phone (phone_e164),
        UNIQUE KEY uq_members_email (email),
        KEY ix_members_name (full_name),
        KEY ix_members_status_joined (status, joined_on),
        CONSTRAINT fk_members_user FOREIGN KEY (user_id) REFERENCES users (id),
        CONSTRAINT fk_members_created_by FOREIGN KEY (created_by) REFERENCES users (id),
        CONSTRAINT fk_members_updated_by FOREIGN KEY (updated_by) REFERENCES users (id)
      ) ${TABLE}`);

    await q.query(`
      CREATE TABLE member_notes (
        id          BIGINT UNSIGNED NOT NULL AUTO_INCREMENT,
        member_id   BIGINT UNSIGNED NOT NULL,
        body        VARCHAR(2000) NOT NULL,
        created_by  BIGINT UNSIGNED NOT NULL,
        created_at  DATETIME(3) NOT NULL DEFAULT CURRENT_TIMESTAMP(3),
        PRIMARY KEY (id),
        KEY ix_member_notes_member (member_id, created_at),
        CONSTRAINT fk_member_notes_member FOREIGN KEY (member_id) REFERENCES members (id),
        CONSTRAINT fk_member_notes_author FOREIGN KEY (created_by) REFERENCES users (id)
      ) ${TABLE}`);

    await q.query(`
      CREATE TABLE membership_plans (
        id            BIGINT UNSIGNED NOT NULL AUTO_INCREMENT,
        code          VARCHAR(32)   NOT NULL,
        name          VARCHAR(80)   NOT NULL,
        duration_days INT UNSIGNED  NOT NULL,
        price         DECIMAL(12,2) NOT NULL COMMENT 'Amount the member pays (GST-inclusive when tax_inclusive = 1)',
        tax_rate      DECIMAL(5,2)  NOT NULL DEFAULT 0.00 COMMENT 'Percent, e.g. 18.00',
        tax_inclusive TINYINT(1)    NOT NULL DEFAULT 1,
        sac_code      VARCHAR(10)   NULL,
        features      JSON          NOT NULL,
        is_active     TINYINT(1)    NOT NULL DEFAULT 1,
        is_popular    TINYINT(1)    NOT NULL DEFAULT 0,
        display_order INT           NOT NULL DEFAULT 0,
        created_by    BIGINT UNSIGNED NULL,
        updated_by    BIGINT UNSIGNED NULL,
        created_at    DATETIME(3)   NOT NULL DEFAULT CURRENT_TIMESTAMP(3),
        updated_at    DATETIME(3)   NOT NULL DEFAULT CURRENT_TIMESTAMP(3) ON UPDATE CURRENT_TIMESTAMP(3),
        version       INT UNSIGNED  NOT NULL DEFAULT 1,
        PRIMARY KEY (id),
        UNIQUE KEY uq_plans_code (code),
        CONSTRAINT ck_plans_duration CHECK (duration_days BETWEEN 1 AND 3660),
        CONSTRAINT ck_plans_price CHECK (price >= 0),
        CONSTRAINT ck_plans_tax CHECK (tax_rate >= 0 AND tax_rate <= 100)
      ) ${TABLE}`);

    await q.query(`
      CREATE TABLE memberships (
        id                     BIGINT UNSIGNED NOT NULL AUTO_INCREMENT,
        member_id              BIGINT UNSIGNED NOT NULL,
        plan_id                BIGINT UNSIGNED NOT NULL,
        plan_code              VARCHAR(32)   NOT NULL COMMENT 'Snapshot at purchase',
        plan_name              VARCHAR(80)   NOT NULL COMMENT 'Snapshot at purchase',
        plan_duration_days     INT UNSIGNED  NOT NULL COMMENT 'Snapshot at purchase',
        price_paid             DECIMAL(12,2) NOT NULL COMMENT 'Snapshot at purchase',
        tax_rate               DECIMAL(5,2)  NOT NULL COMMENT 'Snapshot at purchase',
        tax_inclusive          TINYINT(1)    NOT NULL,
        kind                   ENUM('NEW','RENEWAL','UPGRADE','DOWNGRADE','CORRECTION') NOT NULL,
        status                 ENUM('PENDING','ACTIVE','FROZEN','EXPIRED','SUPERSEDED','CANCELLED') NOT NULL,
        start_date             DATE          NOT NULL,
        end_date               DATE          NOT NULL COMMENT 'Inclusive; moves only through approved freezes or audited corrections',
        superseded_on          DATE          NULL COMMENT 'Upgrade activation date; benefits end the day before',
        frozen_days_total      INT UNSIGNED  NOT NULL DEFAULT 0,
        previous_membership_id BIGINT UNSIGNED NULL,
        source                 ENUM('PAYMENT','IMPORT','CORRECTION') NOT NULL,
        source_ref             VARCHAR(64)   NULL COMMENT 'Payment / renewal request / import key; unique per member for idempotency',
        created_by             BIGINT UNSIGNED NULL,
        created_at             DATETIME(3)   NOT NULL DEFAULT CURRENT_TIMESTAMP(3),
        updated_at             DATETIME(3)   NOT NULL DEFAULT CURRENT_TIMESTAMP(3) ON UPDATE CURRENT_TIMESTAMP(3),
        version                INT UNSIGNED  NOT NULL DEFAULT 1,
        PRIMARY KEY (id),
        UNIQUE KEY uq_memberships_source (member_id, source_ref),
        KEY ix_memberships_member_status (member_id, status, end_date),
        KEY ix_memberships_daily (status, start_date, end_date),
        CONSTRAINT fk_memberships_member FOREIGN KEY (member_id) REFERENCES members (id),
        CONSTRAINT fk_memberships_plan FOREIGN KEY (plan_id) REFERENCES membership_plans (id),
        CONSTRAINT fk_memberships_previous FOREIGN KEY (previous_membership_id) REFERENCES memberships (id),
        CONSTRAINT fk_memberships_created_by FOREIGN KEY (created_by) REFERENCES users (id),
        CONSTRAINT ck_memberships_dates CHECK (end_date >= start_date)
      ) ${TABLE}`);

    await q.query(`
      CREATE TABLE membership_events (
        id             BIGINT UNSIGNED NOT NULL AUTO_INCREMENT,
        membership_id  BIGINT UNSIGNED NOT NULL,
        event          VARCHAR(40)  NOT NULL,
        from_status    VARCHAR(20)  NULL,
        to_status      VARCHAR(20)  NULL,
        effective_date DATE         NOT NULL,
        detail         JSON         NULL,
        reason         VARCHAR(500) NULL,
        actor_user_id  BIGINT UNSIGNED NULL COMMENT 'NULL = system (scheduled job)',
        created_at     DATETIME(3)  NOT NULL DEFAULT CURRENT_TIMESTAMP(3),
        PRIMARY KEY (id),
        KEY ix_membership_events_membership (membership_id, id),
        CONSTRAINT fk_membership_events_membership FOREIGN KEY (membership_id) REFERENCES memberships (id),
        CONSTRAINT fk_membership_events_actor FOREIGN KEY (actor_user_id) REFERENCES users (id)
      ) ${TABLE}`);

    await q.query(`
      CREATE TABLE membership_freezes (
        id            BIGINT UNSIGNED NOT NULL AUTO_INCREMENT,
        membership_id BIGINT UNSIGNED NOT NULL,
        start_date    DATE NOT NULL,
        end_date      DATE NOT NULL,
        days          INT UNSIGNED NOT NULL,
        reason        VARCHAR(500) NOT NULL,
        status        ENUM('REQUESTED','APPROVED','REJECTED','CANCELLED') NOT NULL DEFAULT 'REQUESTED',
        requested_by  BIGINT UNSIGNED NOT NULL,
        decided_by    BIGINT UNSIGNED NULL,
        decided_at    DATETIME(3) NULL,
        decision_note VARCHAR(500) NULL,
        created_at    DATETIME(3) NOT NULL DEFAULT CURRENT_TIMESTAMP(3),
        updated_at    DATETIME(3) NOT NULL DEFAULT CURRENT_TIMESTAMP(3) ON UPDATE CURRENT_TIMESTAMP(3),
        PRIMARY KEY (id),
        KEY ix_freezes_membership (membership_id, status),
        KEY ix_freezes_status_dates (status, start_date, end_date),
        CONSTRAINT fk_freezes_membership FOREIGN KEY (membership_id) REFERENCES memberships (id),
        CONSTRAINT fk_freezes_requested_by FOREIGN KEY (requested_by) REFERENCES users (id),
        CONSTRAINT fk_freezes_decided_by FOREIGN KEY (decided_by) REFERENCES users (id),
        CONSTRAINT ck_freezes_dates CHECK (end_date >= start_date)
      ) ${TABLE}`);

    await q.query(`
      CREATE TABLE scheduled_plan_changes (
        id                 BIGINT UNSIGNED NOT NULL AUTO_INCREMENT,
        member_id          BIGINT UNSIGNED NOT NULL,
        from_membership_id BIGINT UNSIGNED NOT NULL,
        to_plan_id         BIGINT UNSIGNED NOT NULL,
        kind               ENUM('DOWNGRADE') NOT NULL,
        effective_date     DATE NOT NULL COMMENT 'Day after the current membership ends',
        status             ENUM('PENDING','APPLIED','CANCELLED') NOT NULL DEFAULT 'PENDING',
        applied_membership_id BIGINT UNSIGNED NULL,
        requested_by       BIGINT UNSIGNED NOT NULL,
        cancelled_by       BIGINT UNSIGNED NULL,
        reason             VARCHAR(500) NULL,
        pending_guard      BIGINT UNSIGNED AS (IF(status = 'PENDING', member_id, NULL)) STORED,
        created_at         DATETIME(3) NOT NULL DEFAULT CURRENT_TIMESTAMP(3),
        updated_at         DATETIME(3) NOT NULL DEFAULT CURRENT_TIMESTAMP(3) ON UPDATE CURRENT_TIMESTAMP(3),
        PRIMARY KEY (id),
        UNIQUE KEY uq_plan_changes_one_pending (pending_guard),
        KEY ix_plan_changes_member (member_id, status),
        CONSTRAINT fk_plan_changes_member FOREIGN KEY (member_id) REFERENCES members (id),
        CONSTRAINT fk_plan_changes_from FOREIGN KEY (from_membership_id) REFERENCES memberships (id),
        CONSTRAINT fk_plan_changes_plan FOREIGN KEY (to_plan_id) REFERENCES membership_plans (id),
        CONSTRAINT fk_plan_changes_applied FOREIGN KEY (applied_membership_id) REFERENCES memberships (id),
        CONSTRAINT fk_plan_changes_requested_by FOREIGN KEY (requested_by) REFERENCES users (id),
        CONSTRAINT fk_plan_changes_cancelled_by FOREIGN KEY (cancelled_by) REFERENCES users (id)
      ) ${TABLE}`);

    await q.query(`
      CREATE TABLE scheduled_job_runs (
        id          BIGINT UNSIGNED NOT NULL AUTO_INCREMENT,
        job_name    VARCHAR(80)  NOT NULL,
        run_key     VARCHAR(80)  NOT NULL COMMENT 'e.g. 2026-10-22 for a daily job',
        status      ENUM('RUNNING','SUCCEEDED','FAILED') NOT NULL,
        started_at  DATETIME(3)  NOT NULL DEFAULT CURRENT_TIMESTAMP(3),
        finished_at DATETIME(3)  NULL,
        summary     JSON         NULL,
        error       VARCHAR(1000) NULL,
        PRIMARY KEY (id),
        UNIQUE KEY uq_job_runs (job_name, run_key),
        KEY ix_job_runs_status (status, started_at)
      ) ${TABLE}`);
  }

  public async down(q: QueryRunner): Promise<void> {
    for (const t of ['scheduled_job_runs', 'scheduled_plan_changes', 'membership_freezes', 'membership_events', 'memberships', 'membership_plans', 'member_notes', 'members', 'member_code_sequences']) {
      await q.query(`DROP TABLE ${t}`);
    }
  }
}
