import { createInterface } from 'node:readline';
import dataSource from '../database/data-source';
import { bootstrapAdmin } from '../modules/identity/admin-bootstrap';

/**
 * `npm run setup:admin` — creates the first administrator account.
 * Prompts interactively; for automated provisioning set ADMIN_USERNAME, ADMIN_DISPLAY_NAME and ADMIN_PASSWORD
 * in the environment of that one command only (never in .env).
 */
function ask(question: string, hidden = false): Promise<string> {
  return new Promise((resolve) => {
    const rl = createInterface({ input: process.stdin, output: process.stdout, terminal: true });
    if (hidden) {
      // Suppress echo of typed characters.
      (rl as unknown as { _writeToOutput: (s: string) => void })._writeToOutput = (s: string) => {
        if (s.includes(question)) process.stdout.write(s);
      };
    }
    rl.question(question, (answer) => {
      rl.close();
      if (hidden) process.stdout.write('\n');
      resolve(answer.trim());
    });
  });
}

async function main(): Promise<void> {
  const username = process.env.ADMIN_USERNAME ?? (await ask('Admin username: '));
  const displayName = process.env.ADMIN_DISPLAY_NAME ?? (await ask('Display name: '));
  let password = process.env.ADMIN_PASSWORD;
  if (!password) {
    password = await ask('Password (min 12 chars): ', true);
    const confirm = await ask('Confirm password: ', true);
    if (password !== confirm) throw new Error('Passwords do not match');
  }

  await dataSource.initialize();
  try {
    const admin = await bootstrapAdmin(dataSource, { username, displayName, password });
    console.log(`Administrator "${admin.username}" created (user id ${admin.userId}). Log in at the admin portal.`);
  } finally {
    await dataSource.destroy();
  }
}

main().catch((err: unknown) => {
  console.error(`setup:admin failed: ${err instanceof Error ? err.message : String(err)}`);
  process.exitCode = 1;
});
