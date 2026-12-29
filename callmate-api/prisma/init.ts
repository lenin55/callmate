/**
 * Set up a fresh database for a real deployment: `pnpm db:init`.
 *
 * Unlike `pnpm db:seed`, this deletes nothing and creates no demo users, contacts or calls. It adds the
 * things the app needs to work (disclosure templates, voices, languages, starter playbooks, the spam
 * registry) and one admin account, from ADMIN_EMAIL and ADMIN_SEED_PASSWORD. People sign up through the
 * app itself with Google or an SMS code.
 */
import { PrismaClient } from '@prisma/client';
import { hashPassword } from '../src/lib/password';
import { seedConfig } from './seed-config';

const email = process.env.ADMIN_EMAIL?.trim();
const password = process.env.ADMIN_SEED_PASSWORD;

async function main() {
  if (!email || !password) {
    throw new Error('Set ADMIN_EMAIL and ADMIN_SEED_PASSWORD (12+ characters) to the admin account you want, then run this again.');
  }
  if (password.length < 12) throw new Error('ADMIN_SEED_PASSWORD must be at least 12 characters');
  const prisma = new PrismaClient();
  try {
    await seedConfig(prisma);
    console.log('Templates, voices, languages, playbooks and the spam registry are in place.');
    const existing = await prisma.admin.findUnique({ where: { email } });
    if (existing) {
      console.log(`Admin ${email} already exists; password unchanged. Use "Change password" in the admin console.`);
    } else {
      await prisma.admin.create({ data: { email, name: 'Callmate Admin', passwordHash: await hashPassword(password), role: 'ADMIN' } });
      console.log(`Created admin ${email}.`);
    }
    console.log('Ready. Remove ADMIN_SEED_PASSWORD from .env now; it is only needed for this step.');
  } finally {
    await prisma.$disconnect();
  }
}

void main().catch(err => { console.error(err instanceof Error ? err.message : err); process.exitCode = 1; });
