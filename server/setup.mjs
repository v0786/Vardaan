import { readFile } from 'node:fs/promises';
import { randomUUID } from 'node:crypto';
import { Client } from 'pg';

const [owner, organization, branch] = process.argv.slice(2);
if (!process.env.DATABASE_URL || !owner || !organization?.trim() || !branch?.trim()) {
  throw new Error('Set DATABASE_URL and provide the Supabase Auth owner UUID, organization name, and first branch name.');
}
const db = new Client({ connectionString: process.env.DATABASE_URL });
await db.connect();
try {
  await db.query(await readFile(new URL('./schema.sql', import.meta.url), 'utf8'));
  await db.query('BEGIN');
  const organizationId = randomUUID();
  const branchId = randomUUID();
  await db.query('INSERT INTO vardaan_pos.organizations VALUES ($1,$2)', [organizationId, organization]);
  await db.query('INSERT INTO vardaan_pos.branches VALUES ($1,$2,$3)', [branchId, organizationId, branch]);
  await db.query("INSERT INTO vardaan_pos.memberships VALUES ($1,$2,'owner')", [branchId, owner]);
  await db.query('COMMIT');
  console.log(`Created POS branch ${branchId}.`);
} catch (error) {
  await db.query('ROLLBACK');
  throw error;
} finally {
  await db.end();
}
