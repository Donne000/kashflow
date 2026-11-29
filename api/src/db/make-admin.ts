import 'dotenv/config';
import { eq } from 'drizzle-orm';
import { drizzle } from 'drizzle-orm/node-postgres';
import { Pool } from 'pg';
import { users } from './schema';

/** Donne les droits administrateur à un compte existant : npm run make-admin -- email@exemple.com */
async function main() {
  const email = process.argv[2]?.toLowerCase();
  if (!email) throw new Error('Usage : npm run make-admin -- email@exemple.com');
  const pool = new Pool({
    connectionString: process.env.DATABASE_URL,
    ssl: process.env.DATABASE_SSL === 'true' ? { rejectUnauthorized: false } : undefined,
  });
  const r = await drizzle(pool).update(users).set({ isAdmin: true }).where(eq(users.email, email)).returning({ id: users.id });
  await pool.end();
  console.log(r.length ? `${email} est maintenant administrateur` : `Aucun compte avec l'email ${email}`);
}
main().catch((e) => {
  console.error(e.message);
  process.exit(1);
});
