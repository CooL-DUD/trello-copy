import { execSync } from 'node:child_process';
import path from 'node:path';

/** Applies all migrations to the test database once before the test run. */
export default function setup(): void {
  const url = process.env['TEST_DATABASE_URL'] ?? process.env['DATABASE_URL'];
  if (!url) throw new Error('TEST_DATABASE_URL (or DATABASE_URL) must be set for tests');
  if (!/test/i.test(url)) {
    throw new Error(`Refusing to run tests against a non-test database: ${url}`);
  }
  execSync('npx prisma migrate deploy', {
    cwd: path.resolve(import.meta.dirname, '../..'),
    env: { ...process.env, DATABASE_URL: url },
    stdio: 'pipe',
  });
}
