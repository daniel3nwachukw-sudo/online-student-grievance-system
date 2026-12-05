import { readdir, readFile } from 'node:fs/promises';
import path from 'node:path';
import nextEnv from '@next/env';
import { neon } from '@neondatabase/serverless';

const { loadEnvConfig } = nextEnv;
loadEnvConfig(process.cwd());

const connectionString = process.env.DATABASE_URL;
if (!connectionString) {
  throw new Error('Set DATABASE_URL to your Neon PostgreSQL connection string.');
}

const sql = neon(connectionString);
const migrationsDirectory = path.join(process.cwd(), 'db', 'migrations');
const migrationFiles = (await readdir(migrationsDirectory))
  .filter((file) => /^\d+_.+\.sql$/.test(file))
  .sort();

await sql.query(`
  CREATE TABLE IF NOT EXISTS schema_migrations (
    filename TEXT PRIMARY KEY,
    applied_at TIMESTAMPTZ NOT NULL DEFAULT now()
  )
`);

for (const filename of migrationFiles) {
  const alreadyApplied = await sql.query(
    'SELECT filename FROM schema_migrations WHERE filename = $1',
    [filename]
  );
  if (alreadyApplied.length > 0) continue;

  const migration = await readFile(path.join(migrationsDirectory, filename), 'utf8');
  const statements = migration
    .split(';')
    .map((statement) => statement.trim())
    .filter(Boolean);

  for (const statement of statements) {
    await sql.query(statement);
  }

  await sql.query('INSERT INTO schema_migrations (filename) VALUES ($1)', [filename]);
  console.log(`Applied database migration: ${filename}`);
}

console.log('Neon database migrations are up to date.');
