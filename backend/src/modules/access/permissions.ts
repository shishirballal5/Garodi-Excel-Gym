/**
 * The permission catalog. Keys are stable API: roles reference them in the database.
 * Adding a key here and running `npm run seed` makes it assignable; ADMIN receives every key.
 */
export const PERMISSIONS = {
  'members.read': 'View member profiles and lists',
  'members.create': 'Register members',
  'members.update': 'Edit member profiles and reset member credentials',
  'members.suspend': 'Suspend and reactivate member accounts',
  'members.archive': 'Archive members',
  'member_notes.read': 'Read staff notes on members',
  'member_notes.write': 'Write staff notes on members',
  'plans.manage': 'Create and edit membership plans, prices and tax settings',
  'memberships.read': 'View memberships and their history',
  'memberships.cancel': 'Cancel memberships',
  'memberships.correct': 'Make exceptional membership corrections',
  'memberships.schedule_change': 'Create, modify or cancel scheduled plan changes (downgrades)',
  'freezes.request': 'Request a membership freeze on behalf of a member',
  'freezes.approve': 'Approve or reject membership freezes',
  'payments.read': 'View payments and receipts',
  'payments.counter.confirm': 'Record and confirm counter payments',
  'payments.adjust': 'Make financial adjustments to payments',
  'refunds.request': 'Request refunds',
  'refunds.approve': 'Approve or reject refunds (never their own requests)',
  'reconciliation.manage': 'Run daily reconciliation',
  'cash_sessions.manage': 'Open and close cash register sessions',
  'ledger.read': 'View the ledger',
  'reports.financial': 'View financial reports',
  'attendance.record': 'Record check-ins and check-outs',
  'attendance.correct': 'Correct attendance records',
  'trainers.manage': 'Manage trainer profiles and availability',
  'bookings.manage': 'Manage trainer bookings',
  'content.manage': 'Manage gallery, achievements and website content',
  'enquiries.manage': 'Manage enquiries and follow-ups',
  'inventory.manage': 'Manage products, stock and sales',
  'expenses.submit': 'Submit expenses',
  'expenses.approve': 'Approve expenses',
  'users.manage': 'Create, suspend and reset staff accounts; revoke sessions',
  'roles.manage': 'Create roles, change role permissions and assign roles',
  'audit.read': 'View audit history and security events',
  'settings.manage': 'Change business settings',
} as const;

export type PermissionKey = keyof typeof PERMISSIONS;
export const ALL_PERMISSION_KEYS = Object.keys(PERMISSIONS) as PermissionKey[];

export const SYSTEM_ROLES = {
  ADMIN: { name: 'Administrator', description: 'Full access. Always holds every permission.' },
  STAFF: { name: 'Staff', description: 'Front-desk and operations staff.' },
} as const;

/** Applied only when the STAFF role is first created; admins may change it afterwards. */
export const DEFAULT_STAFF_PERMISSIONS: PermissionKey[] = [
  'members.read',
  'members.create',
  'members.update',
  'member_notes.read',
  'member_notes.write',
  'memberships.read',
  'memberships.schedule_change',
  'freezes.request',
  'payments.read',
  'payments.counter.confirm',
  'refunds.request',
  'cash_sessions.manage',
  'attendance.record',
  'trainers.manage',
  'bookings.manage',
  'content.manage',
  'enquiries.manage',
  'inventory.manage',
  'expenses.submit',
];
