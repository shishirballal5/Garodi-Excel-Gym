import type { EntityManager } from 'typeorm';
import { DEFAULT_STAFF_PERMISSIONS, PERMISSIONS, SYSTEM_ROLES } from '../../modules/access/permissions';

/**
 * Syncs the permission catalog and system roles. Idempotent:
 * - inserts permissions missing from the table and refreshes their descriptions;
 * - creates ADMIN and STAFF if absent (STAFF gets its default permissions only on creation,
 *   so an admin's later changes to STAFF are never undone).
 */
export async function seedAccess(m: EntityManager): Promise<{ permissionsAdded: number; rolesCreated: string[] }> {
  let permissionsAdded = 0;
  for (const [key, description] of Object.entries(PERMISSIONS)) {
    // Separate statements: with mysql2's FOUND_ROWS flag, ON DUPLICATE KEY UPDATE reports matched rows as affected.
    const res: { affectedRows: number } = await m.query('INSERT IGNORE INTO permissions (`key`, description) VALUES (?, ?)', [key, description]);
    if (res.affectedRows === 1) permissionsAdded++;
    else await m.query('UPDATE permissions SET description = ? WHERE `key` = ? AND description <> ?', [description, key, description]);
  }

  const rolesCreated: string[] = [];
  for (const [key, role] of Object.entries(SYSTEM_ROLES)) {
    const res: { affectedRows: number; insertId: number } = await m.query(
      'INSERT IGNORE INTO roles (`key`, name, description, is_system) VALUES (?, ?, ?, 1)',
      [key, role.name, role.description],
    );
    if (res.affectedRows === 1) {
      rolesCreated.push(key);
      if (key === 'STAFF') {
        await m.query('INSERT INTO role_permissions (role_id, permission_id) SELECT ?, id FROM permissions WHERE `key` IN (?)', [
          res.insertId,
          DEFAULT_STAFF_PERMISSIONS,
        ]);
      }
    }
  }
  return { permissionsAdded, rolesCreated };
}
