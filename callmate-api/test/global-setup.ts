import { execSync } from 'node:child_process';
import { PrismaClient } from '@prisma/client';

const TEST_URL = process.env.TEST_DATABASE_URL ?? 'postgresql://callmate:callmate@localhost:5432/callmate_test';

/**
 * Bring the test database to the latest migration, then empty it. Uses `migrate deploy` (non-destructive)
 * plus TRUNCATE rather than `migrate reset`, and refuses any database whose name doesn't end in `_test`.
 */
export default async function setup() {
  if (!/_test(\?|$)/.test(TEST_URL)) throw new Error(`Refusing to clear a non-test database: ${TEST_URL}`);
  execSync('npx prisma migrate deploy', { stdio: 'pipe', env: { ...process.env, DATABASE_URL: TEST_URL } });
  const prisma = new PrismaClient({ datasourceUrl: TEST_URL });
  try {
    const tables = await prisma.$queryRaw<{ tablename: string }[]>`SELECT tablename FROM pg_tables WHERE schemaname = 'public' AND tablename <> '_prisma_migrations'`;
    if (tables.length) await prisma.$executeRawUnsafe(`TRUNCATE ${tables.map(t => `"${t.tablename}"`).join(', ')} CASCADE`);
  } finally {
    await prisma.$disconnect();
  }
}
