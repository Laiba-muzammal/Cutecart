import 'dotenv/config';
import { createPool } from '../../src/db/pool.js';
import { migrateUp } from '../../src/db/migrator.js';
import { runSeed } from '../../seeds/seed.js';

export function createTestPools() {
  const migratorPool = createPool({ role: 'migrator' });
  const appPool = createPool({ role: 'app' });
  const readonlyPool = createPool({ role: 'readonly' });
  return { migratorPool, appPool, readonlyPool };
}

export async function ensureMigratedAndSeeded(migratorPool) {
  const applied = await migrateUp(migratorPool, { logger: null });
  if (applied.length === 0) {
    const { rows } = await migratorPool.query(
      `SELECT
         (SELECT COUNT(*)::int FROM users WHERE deleted_at IS NULL) AS users,
         (SELECT COUNT(*)::int FROM products WHERE deleted_at IS NULL) AS products,
         (SELECT COUNT(*)::int FROM orders) AS orders`
    );
    if (rows[0].users >= 8 && rows[0].products >= 11 && rows[0].orders >= 1) {
      return;
    }
  }
  await runSeed(migratorPool, { logger: null });
}

export async function closeTestPools({ migratorPool, appPool, readonlyPool }) {
  await Promise.all([
    migratorPool?.end(),
    appPool?.end(),
    readonlyPool?.end(),
  ]);
}
